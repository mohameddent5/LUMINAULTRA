"""Reproduce the four overnight bug shapes on a toy, show the audit flags each. python3 test_audit.py"""
import numpy as np
from term_audit import *
# toy fit score = scale term + contact term + residual term; bugs injected
def score(p, contacts=()):
    contact = len(contacts) * p["w_contact"] * 0 + (np.mean(contacts) if len(contacts) else 0.0) * p["w_contact"]
    resid = np.minimum(np.abs(np.array([10, 55, 90, 120.0])) * p["w_resid"], 40)   # clipped at 40
    return p["w_scale"] * 0 + resid.sum() * 0 + contact + np.array([p["w_scale"] * 1.0, resid[1:].sum()])
print(audit_terms(lambda p: score(p, contacts=[]), dict(w_scale=1.0, w_contact=1.0, w_resid=1.0)))
assert audit_terms(lambda p: score(p, contacts=[]), dict(w_contact=1.0, w_scale=1.0, w_resid=1.0))["w_contact"][1] == "INERT"
print(check_bounds_batch([dict(scale=0.5)] * 20, dict(scale=(0.5, 2.0))))
assert "BUG" in check_bounds_batch([dict(scale=0.5)] * 20, dict(scale=(0.5, 2.0)))["scale"]
print("saturation", saturation([10, 55, 90, 120], 40)); assert saturation([10, 55, 90, 120], 40) == 0.75
assert constant_output([0.3] * 10) and not constant_output([0.3, 0.31])
r, miss = detection_rate([None, [1], [], [2]]); assert r == 0.5 and miss == [0, 2]
print("audit assertions passed")
