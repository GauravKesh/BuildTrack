import logging
import time
from collections import deque
from typing import Any, Dict, List, Optional, Sequence, Tuple
from app.core.config import settings

logger = logging.getLogger("cv_tracker")


def compute_iou(boxA: Sequence[float], boxB: Sequence[float]) -> float:
    """Computes standard 2D Intersection-over-Union (IoU) of [x1, y1, x2, y2]."""
    xA = max(boxA[0], boxB[0])
    yA = max(boxA[1], boxB[1])
    xB = min(boxA[2], boxB[2])
    yB = min(boxA[3], boxB[3])
    inter = max(0.0, xB - xA) * max(0.0, yB - yA)
    areaA = max(0.0, boxA[2] - boxA[0]) * max(0.0, boxA[3] - boxA[1])
    areaB = max(0.0, boxB[2] - boxB[0]) * max(0.0, boxB[3] - boxB[1])
    union = areaA + areaB - inter
    if union <= 0.0:
        return 0.0
    return inter / union


class Track:
    """Represents a tracked physical entity (person, vehicle, or machinery) across frames."""

    def __init__(self, track_id: int, bbox: List[float], class_name: str, confidence: float):
        self.track_id: int = track_id
        self.bbox: List[float] = list(bbox)
        self.class_name: str = class_name
        self.confidence: float = confidence
        self.hits: int = 1
        self.age: int = 1
        self.time_since_update: int = 0
        self.history: deque = deque(maxlen=30)
        self.history.append(list(bbox))

        # Temporal Voting Debounce buffer (e.g. 5 frames)
        window_size = max(3, settings.CV_VOTING_WINDOW_FRAMES)
        self.violation_history: deque = deque(maxlen=window_size)
        self.last_missing_ppe: List[str] = []

    def update(self, bbox: List[float], confidence: float, is_violation: bool, missing_ppe: List[str]):
        self.bbox = list(bbox)
        self.confidence = confidence
        self.hits += 1
        self.age += 1
        self.time_since_update = 0
        self.history.append(list(bbox))
        self.violation_history.append(is_violation)
        self.last_missing_ppe = list(missing_ppe)

    def mark_missed(self):
        self.age += 1
        self.time_since_update += 1

    @property
    def is_confirmed_violation(self) -> bool:
        """
        True only if violation is sustained across K of W frames in the temporal buffer.
        Eliminates single-frame head-turn or shadow flickering.
        """
        if not settings.CV_TEMPORAL_DEBOUNCE_ENABLED:
            return bool(self.violation_history and self.violation_history[-1])

        min_frames = min(len(self.violation_history), settings.CV_MIN_VIOLATION_FRAMES)
        positive_count = sum(1 for v in self.violation_history if v)
        return positive_count >= min_frames


class MultiObjectTracker:
    """
    Lightweight, high-performance ByteTrack-style multi-object tracker with
    temporal debouncing per camera stream.
    """

    def __init__(self, max_age: int = 15, iou_threshold: float = 0.35):
        self.max_age: int = max_age
        self.iou_threshold: float = iou_threshold
        self._next_id: int = 1
        # Map of camera_id -> List of active Track instances
        self.camera_tracks: Dict[str, List[Track]] = {}

    def update(
        self,
        camera_id: str,
        person_detections: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """
        Associates person detections with tracks for this camera.
        Applies N-of-M temporal voting debounce.
        Returns enriched person detections containing persistent track_id and debounced violation status.
        """
        if not settings.CV_TRACKING_ENABLED:
            # Pass through with dummy track IDs if tracking is disabled
            for idx, p in enumerate(person_detections):
                p["track_id"] = idx + 1
                p["is_confirmed_violation"] = bool(p.get("missing_ppe"))
            return person_detections

        tracks = self.camera_tracks.get(camera_id, [])

        # Match existing tracks with detections via greedy IoU assignment
        matched_tracks, matched_dets = set(), set()
        matches: List[Tuple[int, int]] = []

        if tracks and person_detections:
            iou_matrix = []
            for t_idx, track in enumerate(tracks):
                row = []
                for d_idx, det in enumerate(person_detections):
                    row.append(compute_iou(track.bbox, det.get("bbox", [])))
                iou_matrix.append(row)

            # Greedy matching highest IoU first
            pairs = []
            for t_idx in range(len(tracks)):
                for d_idx in range(len(person_detections)):
                    score = iou_matrix[t_idx][d_idx]
                    if score >= self.iou_threshold:
                        pairs.append((score, t_idx, d_idx))

            pairs.sort(key=lambda x: x[0], reverse=True)
            for _, t_idx, d_idx in pairs:
                if t_idx in matched_tracks or d_idx in matched_dets:
                    continue
                matched_tracks.add(t_idx)
                matched_dets.add(d_idx)
                matches.append((t_idx, d_idx))

        # Update matched tracks
        for t_idx, d_idx in matches:
            det = person_detections[d_idx]
            is_violation = bool(det.get("missing_ppe"))
            tracks[t_idx].update(
                bbox=det.get("bbox", []),
                confidence=float(det.get("confidence", 0.0)),
                is_violation=is_violation,
                missing_ppe=det.get("missing_ppe", []),
            )
            det["track_id"] = tracks[t_idx].track_id
            det["is_confirmed_violation"] = tracks[t_idx].is_confirmed_violation
            det["dwell_frames"] = tracks[t_idx].age

        # Create new tracks for unmatched detections
        for d_idx, det in enumerate(person_detections):
            if d_idx not in matched_dets:
                t_id = self._next_id
                self._next_id += 1
                is_violation = bool(det.get("missing_ppe"))
                new_track = Track(
                    track_id=t_id,
                    bbox=det.get("bbox", []),
                    class_name="person",
                    confidence=float(det.get("confidence", 0.0)),
                )
                new_track.violation_history.append(is_violation)
                tracks.append(new_track)
                det["track_id"] = t_id
                det["is_confirmed_violation"] = new_track.is_confirmed_violation
                det["dwell_frames"] = 1

        # Mark missed for unmatched tracks
        for t_idx, track in enumerate(tracks):
            if t_idx not in matched_tracks:
                track.mark_missed()

        # Remove dead tracks that exceeded max_age
        active_tracks = [t for t in tracks if t.time_since_update <= self.max_age]
        self.camera_tracks[camera_id] = active_tracks

        return person_detections


cv_tracker = MultiObjectTracker()
