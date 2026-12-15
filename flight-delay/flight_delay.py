"""
기상 데이터로 항공기 지연을 예측하고, 긴급 화물의 우선 운송 순서를 정하는 프로그램

탐구 질문
  1) 기압, 풍속, 강수량 등의 기상 데이터를 활용하여 항공기 지연을 예측하고
     항공 물류 시스템을 최적화할 수 있을까?
  2) 기상 악화로 항공편이 지연될 때 긴급 물품을 우선 운송하는 최적의 기준은 무엇일까?

실행 방법:  python flight_delay.py   (Python 3.8 이상, 추가 설치 필요 없음)
"""

import math

# ------------------------------------------------------------
# 1. 기상 요인: 값을 0~1 점수로 바꾸는 방법, 가중치, 관련 지구과학 개념
# ------------------------------------------------------------

def clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(hi, x))


FACTORS = [
    # (키, 이름, 단위, 점수 함수, 가중치, 관련 개념)
    ("p", "기압", "hPa", lambda v: clamp((1013 - v) / 35), 2.0,
     "저기압 중심에서는 상승 기류로 구름과 비가 생긴다."),
    ("dp", "3시간 기압 변화", "hPa", lambda v: clamp(-v / 6), 1.6,
     "기압이 급히 떨어지면 전선이나 저기압이 다가오고 있다는 신호다."),
    ("ws", "풍속", "m/s", lambda v: clamp((v - 7) / 18), 3.0,
     "기압 차이가 클수록(등압선 간격이 좁을수록) 바람이 강해져 이착륙이 어렵다."),
    ("rn", "시간당 강수량", "mm", lambda v: clamp(v / 30), 2.0,
     "전선이 지나갈 때 강한 비가 내리고, 적란운은 집중 호우를 만든다."),
    ("vis", "시정", "m", lambda v: clamp((3000 - v) / 2700), 3.0,
     "안개는 지표 부근 공기가 냉각되어 생기며 시야를 가려 운항을 제한한다."),
]

# 악기상: (이름, 가산점, 최대 지연 시간[분], 설명)
HAZARDS = {
    "none": ("없음", 0.0, 360, ""),
    "fog": ("안개", 1.6, 240, "안개: 짧고 국지적인 지연"),
    "ts": ("뇌우", 2.0, 120, "뇌우: 적란운의 강한 하강 기류로 이착륙이 위험"),
    "typ": ("태풍", 4.0, 1440, "태풍: 길고 광범위한 결항"),
}

PRESETS = [
    ("맑음", dict(p=1022, dp=0.5, ws=3, rn=0, vis=10000), "none"),
    ("한랭 전선 통과", dict(p=1002, dp=-4, ws=14, rn=15, vis=5000), "none"),
    ("짙은 안개", dict(p=1018, dp=0, ws=1, rn=0, vis=200), "fog"),
    ("여름철 뇌우", dict(p=1004, dp=-2, ws=17, rn=40, vis=2500), "ts"),
    ("태풍 접근", dict(p=965, dp=-8, ws=30, rn=55, vis=1500), "typ"),
]


def predict_delay(weather, hazard):
    """지연 위험도(0~1), 예상 지연 시간(분), 요인별 점수를 돌려준다."""
    z = -4.2                                   # 기준값: 맑은 날은 위험도가 거의 0
    scores = []
    for key, name, unit, f, w, concept in FACTORS:
        x = f(weather[key])
        z += w * x
        scores.append((name, x, concept))
    _, add, max_delay, _ = HAZARDS[hazard]
    z += add

    prob = 1 / (1 + math.exp(-z))              # 로지스틱 함수로 0~1 확률로 변환

    if hazard == "none" and scores[4][1] > 0.6:  # 악기상 선택 없이 시정만 나쁠 때
        max_delay = 240
    delay = 0 if prob < 0.1 else round(prob * max_delay / 5) * 5
    return prob, delay, scores


# ------------------------------------------------------------
# 2. 화물 우선순위
# ------------------------------------------------------------

CATEGORIES = {
    "med": ("의료·혈액", 50),
    "vac": ("백신·의약품", 40),
    "food": ("신선식품", 25),
    "part": ("산업 부품", 15),
    "gen": ("일반 화물", 5),
}

# 예시 화물: (이름, 종류, 허용 시간[시간], 무게[kg], 온도 관리 필요)
SAMPLE_CARGO = [
    ("수혈용 혈액", "med", 3, 40, True),
    ("독감 백신", "vac", 20, 300, True),
    ("이식용 장기 보존 용액", "med", 8, 60, True),
    ("활전복", "food", 14, 250, True),
    ("반도체 장비 부품", "part", 36, 500, False),
    ("전자상거래 소포", "gen", 72, 800, False),
]


def priority_score(cat, hours, temp):
    """점수 = 종류 점수 + 긴급도(허용 시간이 짧을수록 높음, 최대 40) + 온도 관리 10"""
    urgency = clamp(1 - hours / 48) * 40
    return round(CATEGORIES[cat][1] + urgency + (10 if temp else 0))


def plan_cargo(cargo, delay_min, capacity_kg):
    """점수 순으로 정렬하고, 각 화물을 탑재 / 대체 경로 / 대기로 나눈다."""
    rows = []
    for name, cat, hours, weight, temp in cargo:
        rows.append(dict(name=name, cat=cat, hours=hours, weight=weight,
                         temp=temp, score=priority_score(cat, hours, temp)))
    rows.sort(key=lambda r: (-r["score"], r["hours"]))

    left = capacity_kg
    for r in rows:
        if r["hours"] * 60 < delay_min:
            r["plan"] = "대체 경로 (육상·타 공항)"
        elif r["weight"] <= left:
            left -= r["weight"]
            r["plan"] = "다음 항공편 우선 탑재"
        else:
            r["plan"] = "후속 항공편 대기"
    return rows, left


# ------------------------------------------------------------
# 3. 화면 출력과 입력
# ------------------------------------------------------------

def fmt_min(m):
    if m < 60:
        return f"{m}분"
    h, r = divmod(m, 60)
    return f"{h}시간" + (f" {r}분" if r else "")


def bar(x, width=20):
    n = round(x * width)
    return "█" * n + "·" * (width - n)


def show_prediction(weather, hazard):
    prob, delay, scores = predict_delay(weather, hazard)
    pct = round(prob * 100)
    print("\n" + "=" * 60)
    print(f" 지연 위험도: {pct}%    예상 지연 시간: {fmt_min(delay)}")
    print("=" * 60)

    if hazard == "typ" and pct > 70:
        msg = "결항 가능성이 높습니다. 긴급 화물은 대체 경로를 준비하세요."
    elif pct >= 70:
        msg = "지연이 거의 확실합니다. 긴급 화물 우선순위를 다시 정해야 합니다."
    elif pct >= 40:
        msg = "지연 가능성이 있습니다. 허용 시간이 짧은 화물을 점검하세요."
    else:
        msg = "정상 운항이 예상됩니다."
    print(" 판단:", msg)

    print("\n [요인별 영향]")
    for name, x, concept in scores:
        print(f"  {name:<10} {bar(x)} {round(x * 100):>3}")
        print(f"      └ {concept}")
    if hazard != "none":
        print(f"  {'악기상':<10} 가산점 +{HAZARDS[hazard][1]}  ({HAZARDS[hazard][3]})")
    return delay


def show_cargo(cargo, delay, capacity):
    rows, left = plan_cargo(cargo, delay, capacity)
    print("\n [긴급 화물 우선 운송 계획]")
    print(f"  예상 지연 {fmt_min(delay)} / 화물칸 여유 {capacity}kg")
    print("  " + "-" * 74)
    print(f"  {'순위':<4}{'화물':<16}{'종류':<10}{'허용시간':>8}{'무게':>8}{'점수':>6}  판단")
    print("  " + "-" * 74)
    for i, r in enumerate(rows, 1):
        name = r["name"] + (" *" if r["temp"] else "")
        print(f"  {i:<4}{name:<16}{CATEGORIES[r['cat']][0]:<10}"
              f"{str(r['hours']) + 'h':>8}{str(r['weight']) + 'kg':>8}{r['score']:>6}  {r['plan']}")
    print("  " + "-" * 74)
    print(f"  * 온도 관리 필요    남은 화물칸: {left}kg")


def ask_float(prompt, default):
    s = input(f"{prompt} [기본값 {default}]: ").strip()
    if not s:
        return default
    try:
        return float(s)
    except ValueError:
        print("  숫자가 아니어서 기본값을 사용합니다.")
        return default


def input_weather():
    print("\n상황을 고르세요.")
    for i, (name, _, _) in enumerate(PRESETS, 1):
        print(f"  {i}. {name}")
    print(f"  {len(PRESETS) + 1}. 직접 입력")
    choice = input("번호: ").strip()

    if choice.isdigit() and 1 <= int(choice) <= len(PRESETS):
        name, w, h = PRESETS[int(choice) - 1]
        print(f"→ '{name}' 선택: {w}, 악기상={HAZARDS[h][0]}")
        return dict(w), h

    w = {}
    for key, name, unit, *_ in FACTORS:
        default = dict(p=1013, dp=0, ws=5, rn=0, vis=10000)[key]
        w[key] = ask_float(f"  {name}({unit})", default)
    keys = list(HAZARDS)
    print("  악기상: " + ", ".join(f"{i}.{HAZARDS[k][0]}" for i, k in enumerate(keys, 1)))
    h = input("  번호 [기본값 1]: ").strip()
    hazard = keys[int(h) - 1] if h.isdigit() and 1 <= int(h) <= len(keys) else "none"
    return w, hazard


def input_cargo(cargo):
    name = input("  화물 이름: ").strip()
    if not name:
        return
    keys = list(CATEGORIES)
    print("  종류: " + ", ".join(f"{i}.{CATEGORIES[k][0]}" for i, k in enumerate(keys, 1)))
    c = input("  번호: ").strip()
    cat = keys[int(c) - 1] if c.isdigit() and 1 <= int(c) <= len(keys) else "gen"
    hours = ask_float("  허용 시간(시간)", 12)
    weight = ask_float("  무게(kg)", 100)
    temp = input("  온도 관리 필요? (y/n): ").strip().lower() == "y"
    cargo.append((name, cat, hours, weight, temp))


def main():
    print("기상 데이터 기반 항공기 지연 예측 · 긴급 화물 우선 운송 프로그램")
    cargo = list(SAMPLE_CARGO)
    capacity = 1200
    weather, hazard = PRESETS[0][1], PRESETS[0][2]
    delay = 0

    while True:
        print("\n메뉴: 1.기상 입력·지연 예측  2.화물 계획 보기  3.화물 추가"
              "  4.화물 삭제  5.화물칸 여유 변경  0.종료")
        m = input("선택: ").strip()
        if m == "1":
            weather, hazard = input_weather()
            delay = show_prediction(weather, hazard)
            show_cargo(cargo, delay, capacity)
        elif m == "2":
            show_cargo(cargo, delay, capacity)
        elif m == "3":
            input_cargo(cargo)
            show_cargo(cargo, delay, capacity)
        elif m == "4":
            for i, c in enumerate(cargo, 1):
                print(f"  {i}. {c[0]}")
            d = input("  삭제할 번호: ").strip()
            if d.isdigit() and 1 <= int(d) <= len(cargo):
                print(f"  '{cargo.pop(int(d) - 1)[0]}' 삭제")
        elif m == "5":
            capacity = ask_float("  화물칸 여유(kg)", capacity)
            show_cargo(cargo, delay, capacity)
        elif m == "0":
            break


if __name__ == "__main__":
    main()
