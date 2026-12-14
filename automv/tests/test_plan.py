import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from plan import enforce_shot_mix, snap_shots
from schemas import Shot


def shot(kind, section, start, end, name):
    return Shot(
        id=name,
        type=kind,
        section=section,
        start=start,
        end=end,
        prompt="a street at night",
        character_id="lead",
    )


class PlanTest(unittest.TestCase):
    def test_beats_pull_boundaries_and_durations_are_five_or_ten(self):
        beats = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20]
        snapped = snap_shots([
            shot("story_shot", "verse", 0.2, 6.2, "a"),
            shot("lipsync_shot", "chorus", 6.4, 16.4, "b"),
        ], beats, 20)
        self.assertEqual([item.start for item in snapped], [0, 10])
        self.assertTrue(all(item.end - item.start in {5, 10} for item in snapped))

    def test_lipsync_stays_in_the_chorus_and_under_thirty_five_percent(self):
        shots = [
            shot("lipsync_shot", "verse", 0, 10, "a"),
            shot("lipsync_shot", "chorus", 10, 20, "b"),
            shot("lipsync_shot", "chorus", 20, 30, "c"),
            shot("story_shot", "chorus", 30, 40, "d"),
        ]
        mixed = enforce_shot_mix(shots)
        self.assertEqual(mixed[0].type, "story_shot")
        total = sum(item.end - item.start for item in mixed)
        lips = sum(item.end - item.start for item in mixed if item.type == "lipsync_shot")
        self.assertLessEqual(lips / total, 0.35)
        self.assertTrue(all(item.section == "chorus" for item in mixed if item.type == "lipsync_shot"))


if __name__ == "__main__":
    unittest.main()
