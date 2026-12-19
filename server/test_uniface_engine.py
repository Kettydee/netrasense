"""Mock-model tests: no downloads or actual biometric images required."""
import tempfile
import unittest
from types import SimpleNamespace
import numpy as np
from uniface_engine import FaceEngine

class UniFaceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.image = np.zeros((128,128,3), dtype=np.uint8)
        self.face = SimpleNamespace(bbox=np.array([0,0,100,100]), landmarks=np.zeros((5,2)))
        self.faces = [self.face]
        self.emb = np.eye(1,512,dtype=np.float32)[0]
        self.live = True
        self.models = (
            SimpleNamespace(detect=lambda image: self.faces),
            SimpleNamespace(get_normalized_embedding=lambda image, landmarks: self.emb),
            SimpleNamespace(predict=lambda image, bbox: SimpleNamespace(is_real=self.live, confidence=.99)),
        )
        self.engine = FaceEngine(self.tmp.name, models=self.models)
        self.engine.expression_attempted = True

    def test_enroll_recognize_delete(self):
        self.assertTrue(self.engine.enroll_face("Alice",self.image)["success"])
        self.assertEqual(self.engine.recognize_face_and_mood(self.image)["identifiedName"],"Alice")
        self.assertTrue(self.engine.delete_person("Alice"))
        self.assertIsNone(self.engine.recognize_face_and_mood(self.image)["identifiedName"])

    def test_reject_multiple_faces_and_spoof(self):
        self.faces = [self.face,self.face]
        self.assertFalse(self.engine.enroll_face("Alice",self.image)["success"])
        self.faces = [self.face]
        self.live = False
        self.assertFalse(self.engine.enroll_face("Alice",self.image)["success"])

    def test_ambiguous_match(self):
        self.engine.enroll_face("Alice",self.image)
        self.engine.enroll_face("Bob",self.image)
        self.assertIsNone(self.engine.recognize_face_and_mood(self.image)["identifiedName"])

    def test_unknown_embedding(self):
        self.engine.enroll_face("Alice",self.image)
        self.emb = np.roll(self.emb,1)
        self.assertIsNone(self.engine.recognize_face_and_mood(self.image)["identifiedName"])

if __name__ == "__main__":
    unittest.main()
