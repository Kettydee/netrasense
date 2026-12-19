"""Local UniFace engine for explicitly enrolled, consenting familiar contacts.

Upstream: https://github.com/yakhyo/uniface (MIT library; model weights
have separate terms). This is a research prototype, not identity verification.
"""
from __future__ import annotations

import base64
import json
import logging
import os
import tempfile
import threading
from pathlib import Path
from datetime import datetime, timezone

import cv2
import numpy as np

LOG = logging.getLogger(__name__)
MODEL_ID = "uniface-4.6.2-arcface-mnet"
# Conservative starting points, NOT calibrated on NetraSense camera data.
MATCH_THRESHOLD = 0.60
MATCH_MARGIN = 0.08
MAX_SAMPLES = 5
MAX_FRAME_BYTES = 4_000_000

class FaceEngine:
    def __init__(self, storage_dir=None, models=None):
        self.storage_dir = Path(storage_dir or Path(__file__).parent / "known_faces")
        self.storage_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.file = self.storage_dir / "uniface_profiles_v1.json"
        self.lock = threading.RLock()
        self.models = models
        self.expression = None
        self.expression_attempted = False
        self.profiles = {}
        if self.file.exists():
            data = json.loads(self.file.read_text(encoding="utf-8"))
            if data.get("model") != MODEL_ID:
                raise ValueError("Incompatible face embedding model; re-enrollment required")
            self.profiles = data["profiles"]

    def _models(self):
        if self.models is None:
            from uniface.constants import SCRFDWeights, ArcFaceWeights
            from uniface.detection import SCRFD
            from uniface.recognition import ArcFace
            from uniface.spoofing import MiniFASNet
            self.models = (
                SCRFD(model_name=SCRFDWeights.SCRFD_2_5G_KPS),
                ArcFace(model_name=ArcFaceWeights.MNET),
                MiniFASNet(),
            )
        return self.models

    @staticmethod
    def decode_base64_frame(frame_data):
        if not isinstance(frame_data, str) or len(frame_data) > MAX_FRAME_BYTES * 2:
            return None
        try:
            raw = base64.b64decode(frame_data.split(",", 1)[-1], validate=True)
            if len(raw) > MAX_FRAME_BYTES:
                return None
            img = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
            if img is None or max(img.shape[:2]) > 4096:
                return None
            return img
        except (ValueError, cv2.error):
            return None

    @staticmethod
    def _normalized(value):
        vector = np.asarray(value, dtype=np.float32).reshape(-1)
        norm = np.linalg.norm(vector)
        if vector.shape != (512,) or not np.isfinite(vector).all() or not np.isfinite(norm) or norm <= 0:
            raise ValueError("Invalid face embedding")
        return vector / norm

    def _save(self, profiles):
        # No raw photos or pickle; replace atomically in the same directory.
        fd, name = tempfile.mkstemp(dir=self.storage_dir, prefix=".uniface-")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump({"model": MODEL_ID, "profiles": profiles}, f, allow_nan=False)
                f.flush()
                os.fsync(f.fileno())
            os.replace(name, self.file)
        finally:
            if os.path.exists(name):
                os.unlink(name)
        self.profiles = profiles

    def _embedding(self, image, face):
        _, recognizer, spoofer = self._models()
        box = np.asarray(face.bbox, dtype=float)
        if min(box[2] - box[0], box[3] - box[1]) < 64:
            raise ValueError("Face is too small. Move closer to the camera.")
        live = spoofer.predict(image, face.bbox)
        if not live.is_real or live.confidence < 0.70:
            raise ValueError("Live face could not be confirmed. Try better lighting.")
        return self._normalized(recognizer.get_normalized_embedding(image, face.landmarks))

    def enroll_face(self, name, frame_bgr):
        name = name.strip()
        if not name or len(name) > 100 or frame_bgr is None:
            return {"success": False, "error": "Valid name and camera frame required."}
        with self.lock:
            try:
                detector, _, _ = self._models()
                faces = detector.detect(frame_bgr)
                if len(faces) != 1:
                    return {"success": False, "error": "Exactly one consenting face is required."}
                embedding = self._embedding(frame_bgr, faces[0])
                previous = self.profiles.get(name, {})
                samples = (previous.get("samples", []) + [embedding.tolist()])[-MAX_SAMPLES:]
                updated = dict(self.profiles)
                updated[name] = {"samples": samples, "enrolled_at": datetime.now(timezone.utc).isoformat()}
                self._save(updated)
                return {"success": True, "name": name, "samplesCount": len(samples)}
            except ValueError as exc:
                return {"success": False, "error": str(exc)}
            except Exception:
                LOG.exception("UniFace enrollment failed")
                return {"success": False, "error": "UniFace unavailable; check local model installation."}

    def _match(self, embedding):
        scores = []
        for name, profile in self.profiles.items():
            samples = [self._normalized(s) for s in profile["samples"]]
            if samples:
                scores.append((max(float(np.dot(embedding, s)) for s in samples), name))
        scores.sort(reverse=True)
        if not scores:
            return None, 0.0
        best, name = scores[0]
        runner_up = scores[1][0] if len(scores) > 1 else -1.0
        if best < MATCH_THRESHOLD or best - runner_up < MATCH_MARGIN:
            return None, best
        return name, best

    def _expression(self, image, face):
        # Optional; do not describe a person's internal emotional state.
        if not self.expression_attempted:
            self.expression_attempted = True
            try:
                from uniface.attribute import Emotion
                self.expression = Emotion()
            except Exception:
                LOG.warning("Optional expression model unavailable", exc_info=True)
        if self.expression is not None:
            try:
                result = self.expression.predict(image, face)
                if result.confidence >= 0.70:
                    label = result.emotion.lower()
                    return {"happy": "Smile-like expression", "surprise": "Surprise-like expression",
                            "neutral": "Neutral expression"}.get(label, "Expression uncertain")
            except Exception:
                LOG.warning("Expression prediction unavailable", exc_info=True)
        return "Expression uncertain"

    def recognize_face_and_mood(self, frame_bgr):
        if frame_bgr is None:
            return {"success": False, "error": "Invalid camera frame."}
        with self.lock:
            try:
                detector, _, _ = self._models()
                faces = detector.detect(frame_bgr)
                result = {"success": True, "peopleCount": len(faces), "identified": False,
                          "identifiedName": None, "mood": "Not assessed", "moodEmoji": "👤",
                          "distanceEstimate": "Distance unknown", "actionDescription": "Local face scan",
                          "source": "uniface"}
                if len(faces) != 1:
                    result["speech"] = ("No face detected." if not faces else
                                        "Multiple faces detected. Please scan one person at a time.")
                    return result
                face = faces[0]
                try:
                    embedding = self._embedding(frame_bgr, face)
                except ValueError as exc:
                    result["speech"] = str(exc)
                    return result
                name, similarity = self._match(embedding)
                result.update(identified=bool(name), identifiedName=name,
                              similarity=round(similarity, 3), mood=self._expression(frame_bgr, face))
                result["speech"] = (f"Possible match: {name}." if name else "Face detected. No reliable enrolled match.")
                return result
            except Exception:
                LOG.exception("UniFace scan failed")
                return {"success": False, "error": "UniFace unavailable; check local model installation."}

    def list_enrolled(self):
        with self.lock:
            return [{"name": n, "enrolled_at": p["enrolled_at"], "samples_count": len(p["samples"])}
                    for n, p in self.profiles.items()]

    def delete_person(self, name):
        with self.lock:
            if name not in self.profiles:
                return False
            updated = dict(self.profiles)
            del updated[name]
            self._save(updated)
            return True
