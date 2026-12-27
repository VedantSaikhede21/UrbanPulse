"""Point seed locations for the demo dataset.

Every coordinate sits inside a real serviced ward (see ``app.city``) so the
spatial ``ST_Contains`` join in ``analytics.py`` resolves them. The previous
values were Bengaluru (12.97, 77.59) while the UI claimed Navi Mumbai.
"""

from typing import Dict, Tuple

# key -> (latitude, longitude, human-readable place)
SEED_LOCATIONS: Dict[str, Tuple[float, float, str]] = {
    "airoli": (19.1590, 72.9990, "Airoli, Navi Mumbai"),
    "ghansoli": (19.1250, 73.0020, "Ghansoli, Navi Mumbai"),
    "kopar_khairane": (19.1000, 73.0080, "Kopar Khairane, Navi Mumbai"),
    "sewage": (19.0740, 72.9990, "Vashi, Navi Mumbai"),
    "dumping": (19.0330, 73.0180, "Nerul, Navi Mumbai"),
    "seawoods": (19.0200, 73.0180, "Seawoods, Navi Mumbai"),
    "belapur": (19.0200, 73.0390, "CBD Belapur, Navi Mumbai"),
    "pothole": (19.0440, 73.0660, "Kharghar"),
    "water_leak": (19.0330, 73.0700, "Central Park, Kharghar"),
    "taloja": (19.0790, 73.0930, "Taloja"),
    "streetlight": (19.0260, 73.1020, "Kalamboli"),
    "garbage": (19.0170, 73.0960, "Kamothe"),
    "road_damage": (18.9890, 73.1170, "Panvel"),
}


def location_for(key: str) -> Tuple[float, float]:
    lat, lng, _ = SEED_LOCATIONS[key]
    return lat, lng


def place_for(key: str) -> str:
    return SEED_LOCATIONS[key][2]
