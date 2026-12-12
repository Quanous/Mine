"""
Ultralytics YOLO 기반 차량(자동차/버스/트럭/오토바이) 정밀 카운터

인식률/카운팅 정확도를 높이기 위해 적용한 것:
  1. 모델 자동 선택: 바탕화면(스크립트 폴더)에 받아 둔 yolo11*.pt 를 우선 사용.
     없으면 GPU는 yolo11x + 1280 입력, CPU는 yolo11s + 640 입력을 자동 다운로드
     (멀리 있는 작은 차량까지 잡도록 입력 해상도를 키움)
  2. 클래스 무관 NMS(agnostic_nms): 같은 차가 car/truck/bus 로 동시에 잡혀
     박스가 2개 생기고 2번 카운트되는 문제를 막음
  3. 낮은 탐지 임계값(0.1) + 튜닝된 BoT-SORT(ReID 포함): 가려지거나 흐릿한 프레임에서도
     추적이 끊기지 않게 해서 같은 차가 새 ID 로 다시 카운트되는 것을 줄임
  4. 확정 조건: N 프레임 이상 추적 + 평균 신뢰도 기준 이상일 때만 1회 카운트(오탐 방지)
  5. 종류 투표: 추적되는 동안의 신뢰도 합으로 car/bus/truck 을 결정(프레임별 흔들림 방지)
  6. ID 끊김 보정: 추적기가 ID 를 새로 붙여도, 직전에 사라진 차량의 예상 위치/크기와
     맞으면 같은 차로 간주해 중복 카운트하지 않음
  7. (선택) 가상선 통과 카운트(--line): 도로 영상에서 가장 정확한 방식

CSV 는 바탕화면에 2개 저장됨
  - vehicle_count_log.csv : 주기(기본 1초)별 신규/누적 대수를 종류별로 기록
  - vehicle_events.csv    : 카운트된 차량 1대마다 시간, ID, 종류, 신뢰도, 방향 기록
"""

import argparse
import csv
import os
import tempfile
import time
from datetime import datetime
from pathlib import Path

import cv2


# ---------------------------------------------------------------------------
# 바탕화면 경로 / CSV
# ---------------------------------------------------------------------------
def get_desktop_path() -> Path:
    """윈도우는 레지스트리에서 실제 바탕화면 위치를 찾는다(OneDrive 바탕화면 포함)."""
    if os.name == "nt":
        try:
            import winreg
            key = winreg.OpenKey(
                winreg.HKEY_CURRENT_USER,
                r"Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Folders",
            )
            value, _ = winreg.QueryValueEx(key, "Desktop")
            return Path(os.path.expandvars(value))
        except OSError:
            pass
    home = Path.home()
    for name in ("Desktop", "바탕화면", "바탕 화면"):
        if (home / name).is_dir():
            return home / name
    return home / "Desktop"


DESKTOP = get_desktop_path()
SUMMARY_CSV = DESKTOP / "vehicle_count_log.csv"
EVENTS_CSV = DESKTOP / "vehicle_events.csv"

# 서로 헷갈리기 쉬운 종류(ID 끊김 보정 시 같은 차로 볼 수 있는 그룹)
CONFUSABLE = {"car", "truck", "bus"}

COLORS = {
    "car": (0, 255, 0),
    "bus": (0, 165, 255),
    "truck": (255, 128, 0),
    "motorcycle": (255, 0, 255),
}


class CsvAppender:
    """CSV 추가 기록. 엑셀에서 파일을 열어 둬서 쓰기가 막혀도 데이터를 잃지 않고 나중에 다시 씀."""

    def __init__(self, path: Path, header):
        self.header = header
        self.path = self._prepare(path)
        self.pending = []
        self.warned = False

    def _prepare(self, path: Path) -> Path:
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists():
            try:
                with open(path, "r", newline="", encoding="utf-8-sig") as f:
                    first = next(csv.reader(f), None)
                if first == self.header:
                    return path
            except (OSError, UnicodeDecodeError):
                pass
            # 예전 형식의 파일이 있으면 덮어쓰지 않고 새 이름으로 만든다
            path = path.with_name(f"{path.stem}_{datetime.now():%Y%m%d_%H%M%S}{path.suffix}")
        with open(path, "w", newline="", encoding="utf-8-sig") as f:
            csv.writer(f).writerow(self.header)
        return path

    def add(self, row):
        self.pending.append(row)

    def flush(self) -> bool:
        if not self.pending:
            return True
        try:
            with open(self.path, "a", newline="", encoding="utf-8-sig") as f:
                csv.writer(f).writerows(self.pending)
            self.pending.clear()
            self.warned = False
            return True
        except PermissionError:
            if not self.warned:
                print(f"[WARN] {self.path.name} 이(가) 다른 프로그램(엑셀 등)에서 열려 있어 쓰지 못했습니다. "
                      "닫으면 밀린 기록을 이어서 저장합니다.")
                self.warned = True
            return False

    def final_flush(self):
        if self.flush():
            return
        # 끝까지 막혀 있으면 별도 파일로 저장해서 데이터 보존
        alt = self.path.with_name(f"{self.path.stem}_backup_{datetime.now():%Y%m%d_%H%M%S}.csv")
        with open(alt, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow(self.header)
            w.writerows(self.pending)
        print(f"[WARN] 원래 파일에 쓰지 못해 {alt} 에 저장했습니다.")
        self.pending.clear()


# ---------------------------------------------------------------------------
# 장치 / 모델 / 추적기 설정
# ---------------------------------------------------------------------------
def pick_device():
    try:
        import torch
        if torch.cuda.is_available():
            print(f"[INFO] GPU 사용: {torch.cuda.get_device_name(0)} (FP16)")
            return 0, True, "cuda"
        if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
            print("[INFO] Apple GPU(MPS) 사용")
            return "mps", False, "mps"
    except Exception:
        pass
    print("[INFO] GPU 없음 -> CPU 사용 (더 빠르게: --model yolo11n.pt / 더 정확하게: --model yolo11m.pt)")
    return "cpu", False, "cpu"


SCRIPT_DIR = Path(__file__).resolve().parent

# 장치별로 먼저 찾을 모델 순서(앞쪽이 우선). GPU 는 정확한 순, CPU 는 속도/정확도 균형(s) 우선
MODEL_ORDER = {
    "cuda": ["yolo11x.pt", "yolo11l.pt", "yolo11m.pt", "yolo11s.pt", "yolo11n.pt"],
    "mps": ["yolo11l.pt", "yolo11m.pt", "yolo11s.pt", "yolo11n.pt", "yolo11x.pt"],
    "cpu": ["yolo11s.pt", "yolo11m.pt", "yolo11n.pt", "yolo11l.pt", "yolo11x.pt"],
}


def find_local(name: str):
    """스크립트 폴더(바탕화면) 또는 현재 폴더에 있는 정상 크기의 모델 파일 경로."""
    p = Path(name)
    cands = [p] if p.is_absolute() else [SCRIPT_DIR / p, Path.cwd() / p]
    for f in cands:
        if f.is_file() and f.stat().st_size > 1_000_000:  # 받다 만 파일은 제외
            return f
    return None


def resolve_model(name: str, kind: str) -> str:
    """auto 면 이미 받아 둔 모델을 우선 사용(없을 때만 다운로드)."""
    if name != "auto":
        f = find_local(name)
        return str(f) if f else name
    for m in MODEL_ORDER[kind]:
        f = find_local(m)
        if f:
            return str(f)
    return MODEL_ORDER[kind][0]  # 아무것도 없으면 자동 다운로드


def auto_imgsz(model_path: str, kind: str) -> int:
    if kind == "cuda":
        return 1280
    stem = Path(model_path).stem.lower()
    return 640 if stem.endswith(("n", "s")) else 960  # CPU 에서 작은 모델은 640 이 균형이 좋음


def write_tracker_yaml(reid: bool) -> str:
    """정확도 위주로 튜닝한 BoT-SORT 설정 파일을 임시 폴더에 만든다."""
    cfg = {
        "tracker_type": "botsort",
        "track_high_thresh": 0.25,   # 1차 매칭에 쓰는 탐지 신뢰도
        "track_low_thresh": 0.1,     # 2차(저신뢰) 매칭: 가려진 차량도 추적 유지
        "new_track_thresh": 0.45,    # 새 ID 를 만들 최소 신뢰도(오탐으로 새 ID 생성 방지)
        "track_buffer": 90,          # 사라져도 약 3초간 ID 유지(가림/교차 대비)
        "match_thresh": 0.8,
        "fuse_score": True,
        "gmc_method": "sparseOptFlow",  # 카메라 흔들림 보정
        "proximity_thresh": 0.5,
        "appearance_thresh": 0.8,
        "with_reid": bool(reid),     # 외형 특징으로 같은 차 재식별
        "model": "auto",
    }
    path = Path(tempfile.gettempdir()) / f"car_counter_botsort{'_reid' if reid else ''}.yaml"
    with open(path, "w", encoding="utf-8") as f:
        for k, v in cfg.items():
            if isinstance(v, bool):
                v = "True" if v else "False"
            f.write(f"{k}: {v}\n")
    return str(path)


def open_capture(source, args):
    """웹캠이면 MJPG + 고FPS + 버퍼1 + 고해상도로 연다."""
    is_webcam = isinstance(source, int)
    if is_webcam and os.name == "nt":
        cap = cv2.VideoCapture(source, cv2.CAP_DSHOW)
    else:
        cap = cv2.VideoCapture(source)
    if is_webcam:
        cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
        cap.set(cv2.CAP_PROP_FPS, args.cam_fps)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        if args.width:
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, args.width)
        if args.height:
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, args.height)
    return cap


# ---------------------------------------------------------------------------
# 추적 상태
# ---------------------------------------------------------------------------
class Track:
    def __init__(self, tid, frame_idx):
        self.tid = tid
        self.first_frame = frame_idx
        self.last_frame = None
        self.hits = 0
        self.conf_sum = 0.0
        self.votes = {}
        self.label = None
        self.box = None
        self.center = None
        self.velocity = (0.0, 0.0)
        self.counted = False
        self.prev_side = 0
        self.crossed_dir = None

    @property
    def mean_conf(self):
        return self.conf_sum / max(self.hits, 1)

    def update(self, label, conf, box, frame_idx, line):
        x1, y1, x2, y2 = box
        c = ((x1 + x2) / 2.0, (y1 + y2) / 2.0)
        if self.center is not None and self.last_frame is not None:
            gap = max(frame_idx - self.last_frame, 1)
            v = ((c[0] - self.center[0]) / gap, (c[1] - self.center[1]) / gap)
            self.velocity = (0.6 * self.velocity[0] + 0.4 * v[0],
                             0.6 * self.velocity[1] + 0.4 * v[1])
        self.center, self.box, self.last_frame = c, box, frame_idx
        self.hits += 1
        self.conf_sum += conf
        self.votes[label] = self.votes.get(label, 0.0) + conf
        self.label = max(self.votes.items(), key=lambda kv: kv[1])[0]

        if line is not None:
            side = line_side(line, c)
            if side != 0:
                if self.prev_side != 0 and side != self.prev_side and self.crossed_dir is None:
                    self.crossed_dir = "A->B" if side > 0 else "B->A"
                self.prev_side = side


def line_side(line, p):
    (ax, ay), (bx, by) = line
    cross = (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax)
    return (cross > 0) - (cross < 0)


def find_lost_match(tracks, label, box, frame_idx, merge_frames):
    """새 ID 가 직전에 사라진 차량과 같은 차인지 확인(위치 예측 + 크기 + 종류)."""
    x1, y1, x2, y2 = box
    w, h = x2 - x1, y2 - y1
    c = ((x1 + x2) / 2.0, (y1 + y2) / 2.0)
    best, best_d = None, None
    for t in {id(t): t for t in tracks.values()}.values():
        if t.last_frame is None or t.last_frame >= frame_idx:
            continue  # 이번 프레임에 이미 보인 차량은 제외
        gap = frame_idx - t.last_frame
        if gap > merge_frames:
            continue
        if t.label != label and not (t.label in CONFUSABLE and label in CONFUSABLE):
            continue
        lx1, ly1, lx2, ly2 = t.box
        lw, lh = lx2 - lx1, ly2 - ly1
        ratio = (w * h) / max(lw * lh, 1e-6)
        if not 0.4 <= ratio <= 2.5:
            continue
        px = t.center[0] + t.velocity[0] * gap
        py = t.center[1] + t.velocity[1] * gap
        d = ((c[0] - px) ** 2 + (c[1] - py) ** 2) ** 0.5
        if d <= 0.5 * max(lw, lh) and (best_d is None or d < best_d):
            best, best_d = t, d
    return best


# ---------------------------------------------------------------------------
# 메인
# ---------------------------------------------------------------------------
def parse_args():
    p = argparse.ArgumentParser(description="YOLO 기반 차량 정밀 카운터 (차량당 1회, 바탕화면 CSV 기록)")
    p.add_argument("--source", default="0", help="웹캠 인덱스(기본 0), 영상 파일 경로 또는 RTSP 주소")
    p.add_argument("--model", default="auto",
                   help="YOLO 모델. auto=바탕화면(스크립트 폴더)에 받아 둔 yolo11*.pt 를 자동 사용, 없으면 다운로드")
    p.add_argument("--imgsz", type=int, default=0,
                   help="추론 입력 크기. 0=자동(GPU 1280 / CPU: m 이상 960, s·n 640). 클수록 멀리 있는 차까지 인식")
    p.add_argument("--classes", default="car,bus,truck,motorcycle",
                   help="셀 종류(쉼표 구분). 기본 car,bus,truck,motorcycle")
    p.add_argument("--tracker", default="auto",
                   help="auto=튜닝된 BoT-SORT(+ReID), 또는 botsort.yaml / bytetrack.yaml / yaml 파일 경로")
    p.add_argument("--no-reid", action="store_true", help="ReID(외형 재식별) 끄기 - 약간 빨라짐")
    p.add_argument("--conf", type=float, default=0.1,
                   help="탐지 임계값(낮게 둬야 추적이 안 끊김. 카운트 기준은 --count-conf)")
    p.add_argument("--count-conf", type=float, default=0.45,
                   help="카운트하려면 필요한 평균 신뢰도(높일수록 오탐 감소), 기본 0.45")
    p.add_argument("--confirm-frames", type=int, default=4,
                   help="이 프레임 수 이상 추적돼야 카운트, 기본 4 (FPS 가 아주 낮으면 2~3)")
    p.add_argument("--merge-frames", type=int, default=45,
                   help="ID 가 끊긴 뒤 이 프레임 이내 같은 위치에 다시 나타나면 같은 차로 봄, 기본 45")
    p.add_argument("--line", default="",
                   help="가상선 통과 카운트. 화면 비율 x1,y1,x2,y2 (예: 0,0.6,1,0.6 = 화면 60%% 높이 가로선)")
    p.add_argument("--min-area", type=float, default=0.0,
                   help="화면 대비 이 비율보다 작은 박스는 무시(예: 0.0005). 기본 0=사용 안 함")
    p.add_argument("--augment", action="store_true", help="TTA(테스트시 증강) - 더 정확하지만 2~3배 느림")
    p.add_argument("--cam-fps", type=int, default=60, help="웹캠에 요청할 최대 FPS")
    p.add_argument("--width", type=int, default=1280, help="웹캠 가로 해상도(0=카메라 기본)")
    p.add_argument("--height", type=int, default=720, help="웹캠 세로 해상도(0=카메라 기본)")
    p.add_argument("--interval", type=float, default=1.0, help="요약 CSV 기록 주기(초)")
    p.add_argument("--no-preview", action="store_true", help="미리보기 창 끄기(가장 빠름)")
    return p.parse_args()


def main():
    args = parse_args()

    try:
        from ultralytics import YOLO
    except ImportError:
        raise SystemExit(
            "ultralytics 가 설치돼 있지 않습니다. 아래를 실행하세요:\n"
            "    pip install -U ultralytics opencv-python lap"
        )

    device, half, kind = pick_device()
    model_name = resolve_model(args.model, kind)
    imgsz = args.imgsz or auto_imgsz(model_name, kind)
    print(f"[INFO] 모델: {model_name}, 입력 크기: {imgsz}")
    model = YOLO(model_name)

    # 모델의 클래스 이름으로 ID 를 찾는다(커스텀 모델도 동작)
    names = model.names if isinstance(model.names, dict) else dict(enumerate(model.names))
    name_to_id = {v: k for k, v in names.items()}
    wanted = [s.strip() for s in args.classes.split(",") if s.strip()]
    missing = [w for w in wanted if w not in name_to_id]
    if missing:
        raise SystemExit(f"모델에 없는 클래스: {missing}. 사용 가능: {sorted(name_to_id)}")
    class_ids = [name_to_id[w] for w in wanted]
    labels = {cid: names[cid] for cid in class_ids}

    use_reid = not args.no_reid
    tracker_cfg = write_tracker_yaml(use_reid) if args.tracker == "auto" else args.tracker

    summary = CsvAppender(
        SUMMARY_CSV,
        ["timestamp"] + [f"new_{w}" for w in wanted] + ["new_total"]
        + [f"total_{w}" for w in wanted] + ["total_all"],
    )
    events = CsvAppender(
        EVENTS_CSV,
        ["timestamp", "video_time_sec", "track_id", "type", "avg_confidence", "frames_tracked", "direction"],
    )
    print(f"[INFO] 요약 기록: {summary.path}")
    print(f"[INFO] 차량별 기록: {events.path}")
    print("[INFO] 종료: 미리보기 창에서 'q' (또는 Ctrl+C)")

    source = int(args.source) if args.source.isdigit() else args.source
    is_webcam = isinstance(source, int)
    cap = open_capture(source, args)
    if not cap.isOpened():
        raise SystemExit(f"영상 소스를 열 수 없습니다: {args.source}")
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if src_fps <= 1 or src_fps > 240:
        src_fps = 30.0

    tracks = {}  # track_id -> Track (ID 끊김 보정 시 여러 ID 가 같은 Track 을 가리킴)
    total = {w: 0 for w in wanted}
    window_new = {w: 0 for w in wanted}
    frame_idx = 0
    line_px = None
    last_log_time = time.time()
    fps, prev_t = 0.0, time.time()
    win_name = "vehicle counter (q: quit)"
    if not args.no_preview:
        cv2.namedWindow(win_name, cv2.WINDOW_NORMAL)

    def run_track(frame):
        kw = {"half": True} if half else {}  # 최신 버전은 half=False 를 넘기면 경고가 나옴
        return model.track(
            frame, persist=True, classes=class_ids, conf=args.conf, iou=0.6,
            imgsz=imgsz, tracker=tracker_cfg, device=device,
            agnostic_nms=True, augment=args.augment, verbose=False, **kw,
        )[0]

    def try_count(t: Track):
        if t.counted or t.hits < args.confirm_frames or t.mean_conf < args.count_conf:
            return
        if line_px is not None and t.crossed_dir is None:
            return
        t.counted = True
        total[t.label] += 1
        window_new[t.label] += 1
        video_sec = "" if is_webcam else f"{frame_idx / src_fps:.2f}"
        events.add([datetime.now().strftime("%Y-%m-%d %H:%M:%S"), video_sec, t.tid, t.label,
                    f"{t.mean_conf:.3f}", t.hits, t.crossed_dir or ""])
        print(f"[COUNT] {t.label} (ID{t.tid}, 신뢰도 {t.mean_conf:.2f}) -> "
              + " ".join(f"{k}={v}" for k, v in total.items()))

    def write_summary():
        row = [datetime.now().strftime("%Y-%m-%d %H:%M:%S")]
        row += [window_new[w] for w in wanted] + [sum(window_new.values())]
        row += [total[w] for w in wanted] + [sum(total.values())]
        summary.add(row)
        summary.flush()
        events.flush()
        for w in wanted:
            window_new[w] = 0

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                print("[INFO] 영상을 더 이상 읽을 수 없습니다. 종료합니다.")
                break
            frame_idx += 1
            fh, fw = frame.shape[:2]

            if args.line and line_px is None:
                x1, y1, x2, y2 = [float(v) for v in args.line.split(",")]
                line_px = ((x1 * fw, y1 * fh), (x2 * fw, y2 * fh))

            try:
                res = run_track(frame)
            except Exception as e:
                if args.tracker == "auto" and use_reid and frame_idx == 1:
                    # 설치된 ultralytics 버전이 ReID 를 지원하지 않으면 ReID 없이 다시 시작
                    print(f"[WARN] ReID 사용 불가({e.__class__.__name__}: {e}) -> ReID 없이 진행")
                    use_reid = False
                    tracker_cfg = write_tracker_yaml(False)
                    model = YOLO(model_name)
                    res = run_track(frame)
                else:
                    raise

            boxes = res.boxes
            updated = []
            if boxes is not None and boxes.id is not None:
                ids = boxes.id.int().cpu().tolist()
                clss = boxes.cls.int().cpu().tolist()
                confs = boxes.conf.cpu().tolist()
                xyxy = boxes.xyxy.cpu().tolist()
                min_area_px = args.min_area * fw * fh

                new_dets = []
                for tid, cl, cf, box in zip(ids, clss, confs, xyxy):
                    label = labels.get(cl)
                    if label is None:
                        continue
                    if min_area_px and (box[2] - box[0]) * (box[3] - box[1]) < min_area_px:
                        continue
                    if tid in tracks:
                        t = tracks[tid]
                        t.update(label, cf, box, frame_idx, line_px)
                        updated.append((t, tid))
                    else:
                        new_dets.append((tid, label, cf, box))

                # 기존 차량을 먼저 갱신한 뒤, 새 ID 들을 '방금 사라진 차량'과 비교
                for tid, label, cf, box in new_dets:
                    t = find_lost_match(tracks, label, box, frame_idx, args.merge_frames)
                    if t is None:
                        t = Track(tid, frame_idx)
                    tracks[tid] = t
                    t.update(label, cf, box, frame_idx, line_px)
                    updated.append((t, tid))

                for t, _ in updated:
                    try_count(t)

            # 오래된 추적 정보 정리(메모리)
            if frame_idx % 300 == 0:
                limit = frame_idx - max(300, args.merge_frames * 4)
                for tid in [k for k, t in tracks.items() if t.last_frame is not None and t.last_frame < limit]:
                    del tracks[tid]

            now_t = time.time()
            inst = 1.0 / max(now_t - prev_t, 1e-6)
            fps = inst if fps == 0 else 0.9 * fps + 0.1 * inst
            prev_t = now_t

            if not args.no_preview:
                for t, tid in updated:
                    x1, y1, x2, y2 = [int(v) for v in t.box]
                    color = COLORS.get(t.label, (0, 255, 255)) if t.counted else (128, 128, 128)
                    cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                    cv2.putText(frame, f"ID{t.tid} {t.label} {t.mean_conf:.2f}", (x1, max(y1 - 6, 12)),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.55, color, 2)
                if line_px is not None:
                    a = tuple(int(v) for v in line_px[0])
                    b = tuple(int(v) for v in line_px[1])
                    cv2.line(frame, a, b, (0, 0, 255), 2)
                    cv2.putText(frame, "A", (a[0] + 5, a[1] - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 255), 2)
                info = "  ".join(f"{k}:{v}" for k, v in total.items()) + f"  FPS:{fps:.1f}"
                cv2.rectangle(frame, (0, 0), (min(fw, 14 * len(info) + 20), 36), (0, 0, 0), -1)
                cv2.putText(frame, info, (10, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
                cv2.imshow(win_name, frame)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break

            now = time.time()
            if now - last_log_time >= args.interval:
                print(f"[LOG] 신규 " + " ".join(f"{k}={v}" for k, v in window_new.items())
                      + " | 누적 " + " ".join(f"{k}={v}" for k, v in total.items()) + f" | FPS={fps:.1f}")
                write_summary()
                last_log_time = now
    except KeyboardInterrupt:
        pass
    finally:
        write_summary()          # 마지막 구간까지 빠짐없이 기록
        summary.final_flush()
        events.final_flush()
        cap.release()
        cv2.destroyAllWindows()
        print("[INFO] 최종 누적: " + " ".join(f"{k}={v}" for k, v in total.items())
              + f" (합계 {sum(total.values())})")
        print(f"[INFO] 저장 위치: {summary.path} / {events.path}")


if __name__ == "__main__":
    main()
