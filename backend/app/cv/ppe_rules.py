from typing import Any, Dict, List, Optional, Sequence, Tuple
import math
from app.core.config import settings
from app.cv.tracker import cv_tracker

# PPE every person must wear
REQUIRED_PPE_CLASSES = ["helmet", "vest"]
OPTIONAL_PPE_CLASSES = ["gloves", "boots", "mask"]

# Public construction-PPE and heavy equipment datasets name things differently.
# Map them onto one canonical vocabulary.
CLASS_ALIASES = {
    # Persons / workers
    "person": "person",
    "worker": "person",
    # Helmets / hardhats
    "helmet": "helmet",
    "hardhat": "helmet",
    "hard_hat": "helmet",
    "with_helmet": "helmet",
    "no_helmet": "no_helmet",
    "no_hardhat": "no_helmet",
    "without_helmet": "no_helmet",
    "head": "no_helmet",  # SHWD-style datasets label a bare head as "head"
    # Vests / high-vis
    "vest": "vest",
    "safety_vest": "vest",
    "with_vest": "vest",
    "no_vest": "no_vest",
    "no_safety_vest": "no_vest",
    "without_vest": "no_vest",
    # Optional safety gear
    "gloves": "gloves",
    "mask": "mask",
    "safety_shoes": "boots",
    "boots": "boots",
    # Heavy machinery and site equipment
    "excavator": "excavator",
    "excavators": "excavator",
    "digger": "excavator",
    "backhoe": "excavator",
    "crane": "crane",
    "tower_crane": "crane",
    "mobile_crane": "crane",
    "gantry_crane": "crane",
    "dump_truck": "dump_truck",
    "dump_trucks": "dump_truck",
    "tipper": "dump_truck",
    "truck": "truck",
    "trucks": "truck",
    "heavy_truck": "truck",
    "concrete_truck": "truck",
    "loader": "loader",
    "wheel_loader": "loader",
    "front_loader": "loader",
    "bulldozer": "bulldozer",
    "dozer": "bulldozer",
    "forklift": "forklift",
    "machinery": "machinery",
    "barricade": "barricade",
    "dumpster": "dumpster",
    "safety_net": "safety_net",
}

NEGATIVE_CLASSES = {"no_helmet": "helmet", "no_vest": "vest"}

# Machinery categories that pose crushing / strike-by danger to workers on foot
HAZARD_MACHINERY_CLASSES = {
    "crane",
    "excavator",
    "dump_truck",
    "truck",
    "loader",
    "bulldozer",
    "forklift",
    "machinery",
}

# All equipment classes tracked for site inventory & counts
EQUIPMENT_CLASSES = HAZARD_MACHINERY_CLASSES | {"barricade", "dumpster", "safety_net"}

# A helmet must sit in the top part of the person box to count as worn
HELMET_MAX_RELATIVE_HEIGHT = 0.4


def normalize_class(name: str) -> str:
    key = str(name).strip().lower().replace("-", "_").replace(" ", "_")
    return CLASS_ALIASES.get(key, key)


def _center(bbox: Sequence[float]) -> Tuple[float, float]:
    x1, y1, x2, y2 = bbox
    return (x1 + x2) / 2.0, (y1 + y2) / 2.0


def _inside(point: Tuple[float, float], bbox: Sequence[float]) -> bool:
    x, y = point
    x1, y1, x2, y2 = bbox
    return x1 <= x <= x2 and y1 <= y <= y2


def _belongs_to(item_cls: str, item_bbox: Sequence[float], person_bbox: Sequence[float]) -> bool:
    cx, cy = _center(item_bbox)
    if not _inside((cx, cy), person_bbox):
        return False
    if item_cls in ("helmet", "no_helmet"):
        _, py1, _, py2 = person_bbox
        return cy <= py1 + (py2 - py1) * HELMET_MAX_RELATIVE_HEIGHT
    return True


def point_in_polygon(point: Tuple[float, float], polygon: Sequence[Sequence[float]]) -> bool:
    """
    Ray-casting algorithm to test whether a 2D point (x, y) is inside an arbitrary polygon.
    Polygon is a sequence of (x, y) vertices.
    """
    if not polygon or len(polygon) < 3:
        return True  # No polygon constraint

    x, y = point
    n = len(polygon)
    inside = False

    p1x, p1y = polygon[0][0], polygon[0][1]
    for i in range(1, n + 1):
        p2x, p2y = polygon[i % n][0], polygon[i % n][1]
        if y > min(p1y, p2y):
            if y <= max(p1y, p2y):
                if x <= max(p1x, p2x):
                    if p1y != p2y:
                        xinters = (y - p1y) * (p2x - p1x) / (p2y - p1y) + p1x
                    if p1x == p2x or x <= xinters:
                        inside = not inside
        p1x, p1y = p2x, p2y

    return inside


def box_distance(box1: Sequence[float], box2: Sequence[float]) -> float:
    """
    Calculates minimum Euclidean distance in pixels between two 2D axis-aligned bounding boxes.
    Returns 0.0 if the boxes intersect/overlap.
    """
    dx = max(0.0, max(box1[0] - box2[2], box2[0] - box1[2]))
    dy = max(0.0, max(box1[1] - box2[3], box2[1] - box1[3]))
    return math.hypot(dx, dy)


def estimate_ground_metric_distance(
    person_box: Sequence[float],
    machinery_box: Sequence[float],
    reference_person_height_m: float = 1.75,
) -> Tuple[float, float]:
    """
    Ground-plane perspective projection distance estimator:
    Uses person box height to derive local pixels-per-meter scale factor at the worker's depth.
    Computes Euclidean distance between the ground-contact points:
      - Worker feet: ((x1+x2)/2, y2)
      - Machinery base: ((mx1+mx2)/2, my2)
    Returns (distance_pixels, estimated_distance_meters).
    """
    p_height = max(10.0, person_box[3] - person_box[1])
    ppm = p_height / reference_person_height_m  # Local pixels per meter

    p_feet = ((person_box[0] + person_box[2]) / 2.0, person_box[3])
    m_base = ((machinery_box[0] + machinery_box[2]) / 2.0, machinery_box[3])

    pix_dist = math.hypot(p_feet[0] - m_base[0], p_feet[1] - m_base[1])
    # If boxes overlap, distance is zero
    b_dist = box_distance(person_box, machinery_box)
    if b_dist == 0.0:
        return 0.0, 0.0

    meter_dist = round(pix_dist / max(1.0, ppm), 2)
    return round(pix_dist, 2), meter_dist


def evaluate_frame_ppe(
    detections: List[Dict[str, Any]],
    proximity_margin: float = 60.0,
    proximity_meters: float = 3.5,
    camera_id: str = "default",
    roi_polygon: Optional[Sequence[Sequence[float]]] = None,
    excluded_polygons: Optional[List[Sequence[Sequence[float]]]] = None,
) -> Dict[str, Any]:
    """
    Per-person PPE compliance and machinery proximity analysis for one frame.
    Integrates:
    - Multi-Object Tracking & N-of-M Temporal Voting Debounce (eliminates single-frame flicker)
    - Polygonal Geofenced Danger Zones (ROI masking)
    - Ground-Plane Metric Distance Projection (evaluates in true meters)

    Returns dict: compliant, missing_ppe, persons_count, violating_persons, persons,
    equipment_counts, machinery_hazards, has_machinery_hazard.
    """
    normalized = []
    for d in detections:
        bbox = d.get("bbox")
        if not bbox or len(bbox) != 4:
            continue
        c_norm = normalize_class(d.get("class_name", ""))
        conf = float(d.get("confidence", 0.0))
        normalized.append((c_norm, [float(v) for v in bbox], conf))

    person_boxes = [b for c, b, conf in normalized if c == "person"]
    items = [(c, b, conf) for c, b, conf in normalized if c != "person"]

    # Calculate equipment counts and extract machinery hazard boxes
    equipment_counts: Dict[str, int] = {}
    machinery_boxes: List[Dict[str, Any]] = []
    for c, b, conf in items:
        if c in EQUIPMENT_CLASSES:
            equipment_counts[c] = equipment_counts.get(c, 0) + 1
        if c in HAZARD_MACHINERY_CLASSES:
            machinery_boxes.append({"class_name": c, "bbox": b, "confidence": conf})

    persons: List[Dict[str, Any]] = []
    for pbox in person_boxes:
        feet_point = ((pbox[0] + pbox[2]) / 2.0, pbox[3])

        # 1. Check ROI Geofencing
        if roi_polygon and not point_in_polygon(feet_point, roi_polygon):
            # Worker is outside the active construction ROI (e.g. background road)
            continue

        is_in_excluded = False
        if excluded_polygons:
            for ex_poly in excluded_polygons:
                if point_in_polygon(feet_point, ex_poly):
                    is_in_excluded = True
                    break

        if is_in_excluded:
            # Safe zone (canteen / break area) - compliance enforced as OK
            persons.append({"bbox": pbox, "missing_ppe": [], "in_safe_zone": True})
            continue

        worn = {c for c, b, _ in items if c in REQUIRED_PPE_CLASSES and _belongs_to(c, b, pbox)}
        flagged = {NEGATIVE_CLASSES[c] for c, b, _ in items if c in NEGATIVE_CLASSES and _belongs_to(c, b, pbox)}
        missing = sorted({req for req in REQUIRED_PPE_CLASSES if req not in worn} | flagged)
        persons.append({"bbox": pbox, "missing_ppe": [f"missing_{m}" for m in missing]})

    # Head/PPE-only model fallback when no person boxes are found
    if not person_boxes:
        for c, b, _ in items:
            if c in NEGATIVE_CLASSES:
                persons.append({"bbox": b, "missing_ppe": [f"missing_{NEGATIVE_CLASSES[c]}"]})
            elif c == "helmet":
                persons.append({"bbox": b, "missing_ppe": []})

    # 2. Multi-Object Tracking & Temporal Debouncing (Pillars 1 & 2)
    # Associates persistent Track ID and applies N-of-M voting window per tracked worker
    persons = cv_tracker.update(camera_id, persons)

    # Violations are confirmed only after sustained across temporal debounce buffer
    violating = [p for p in persons if p.get("is_confirmed_violation", bool(p["missing_ppe"]))]
    missing_all = sorted({m for p in violating for m in p["missing_ppe"]})

    # 3. Ground-Plane Metric Proximity & Strike-by Hazard (Pillars 3 & 4)
    machinery_hazards: List[Dict[str, Any]] = []
    for p in persons:
        pbox = p["bbox"]
        for m in machinery_boxes:
            mbox = m["bbox"]
            dist_px, dist_meters = estimate_ground_metric_distance(pbox, mbox)
            raw_box_dist = box_distance(pbox, mbox)

            # Hazard condition: either screen distance <= proximity_margin OR true metric distance <= proximity_meters
            is_hazard = (raw_box_dist <= proximity_margin) or (dist_meters <= proximity_meters)

            if is_hazard:
                machinery_hazards.append({
                    "person_bbox": pbox,
                    "person_track_id": p.get("track_id"),
                    "machinery_bbox": mbox,
                    "machinery_type": m["class_name"],
                    "distance_px": round(dist_px, 1),
                    "distance_meters": dist_meters,
                    "overlapping": raw_box_dist == 0.0,
                })

    return {
        "compliant": len(violating) == 0,
        "missing_ppe": missing_all,
        "persons_count": len(persons),
        "violating_persons": len(violating),
        "persons": persons,
        "equipment_counts": equipment_counts,
        "machinery_hazards": machinery_hazards,
        "has_machinery_hazard": bool(machinery_hazards),
    }


def required_classes_supported(model_class_names: Optional[Sequence[str]]) -> bool:
    """True if a detector's label set can express every required PPE item."""
    if not model_class_names:
        return False
    names = {normalize_class(n) for n in model_class_names}
    return all(req in names or f"no_{req}" in names for req in REQUIRED_PPE_CLASSES)
