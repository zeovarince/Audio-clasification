"""Audit korpus Model 3 untuk mendukung revisi artikel; hanya pustaka standar."""
import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class LegacyMT:
    """MT19937 dan interval rejection untuk permutation RandomState legacy."""
    def __init__(self, seed):
        self.state = [seed]
        for i in range(1, 624):
            p = self.state[-1]
            self.state.append((1812433253 * (p ^ (p >> 30)) + i) & 0xffffffff)
        self.index = 624

    def uint32(self):
        if self.index >= 624:
            for i in range(624):
                y = (self.state[i] & 0x80000000) | (self.state[(i + 1) % 624] & 0x7fffffff)
                self.state[i] = self.state[(i + 397) % 624] ^ (y >> 1) ^ (0x9908b0df if y & 1 else 0)
            self.index = 0
        y = self.state[self.index]
        self.index += 1
        y ^= y >> 11
        y ^= (y << 7) & 0x9d2c5680
        y ^= (y << 15) & 0xefc60000
        y ^= y >> 18
        return y & 0xffffffff

    def interval(self, n):
        mask = (1 << n.bit_length()) - 1
        while True:
            value = self.uint32() & mask
            if value <= n:
                return value

    def permutation(self, values):
        values = list(values)
        for i in range(len(values) - 1, 0, -1):
            j = self.interval(i)
            values[i], values[j] = values[j], values[i]
        return values


def main():
    paths = {}
    for folder in ("berisik", "non-berisik"):
        for path in (ROOT / folder).rglob("*"):
            if path.is_file() and path.suffix.lower() == ".mp3":
                if path.name in paths:
                    raise ValueError("Nama file tidak unik")
                paths[path.name] = path
    with (ROOT / "model3.0/output_fitur_berisik.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    if Counter(r["label"] for r in rows) != {"berisik": 100, "non-berisik": 100}:
        raise ValueError("Rekonstruksi ini mengasumsikan 100 file per kelas")
    for r in rows:
        r["hash"] = hashlib.md5(paths[r["file"]].read_bytes()).hexdigest()
        match = re.match(r"^(\d+-\d+)", r["file"])
        if not match:
            raise ValueError("Awalan tidak ditemukan")
        r["prefix"] = match.group(1)
    groups = defaultdict(list)
    for r in rows:
        groups[r["hash"]].append(r)
    duplicates = [g for g in groups.values() if len(g) > 1]
    rng = LegacyMT(42)
    train, test = [], []
    for label in ("non-berisik", "berisik"):
        shuffled = rng.permutation(r for r in rows if r["label"] == label)
        train.extend(shuffled[:80])
        test.extend(shuffled[80:])
    train_hash = {r["hash"] for r in train}
    train_prefix = {r["prefix"] for r in train}
    test_prefix = {r["prefix"] for r in test}
    result = {
        "files": len(rows),
        "duplicate_groups": len(duplicates),
        "files_in_duplicate_groups": sum(map(len, duplicates)),
        "redundant_copies": sum(len(g) - 1 for g in duplicates),
        "cross_label_duplicate_groups": sum(len({r["label"] for r in g}) > 1 for g in duplicates),
        "train_files": len(train),
        "test_files": len(test),
        "test_files_with_train_duplicate": sum(r["hash"] in train_hash for r in test),
        "prefixes_total": len({r["prefix"] for r in rows}),
        "prefixes_in_test": len(test_prefix),
        "prefixes_shared": len(test_prefix & train_prefix),
        "split": "balanced stratified reconstruction, seed 42, legacy MT19937",
        "prefix_definition": r"^(\d+-\d+)",
    }
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()

