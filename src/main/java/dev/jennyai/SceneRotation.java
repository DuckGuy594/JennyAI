package dev.jennyai;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Shuffles one profile's eligible scenes without repeats until each has been used once. */
final class SceneRotation {
    private static final class Cycle {
        List<String> profile = List.of();
        final List<String> remaining = new ArrayList<>();
        String last;
    }

    private final Map<UUID, Cycle> cycles = new HashMap<>();

    synchronized String next(UUID jenny, List<String> eligible) {
        if (eligible == null || eligible.isEmpty()) return null;
        Cycle cycle = cycles.computeIfAbsent(jenny, ignored -> new Cycle());
        if (!cycle.profile.equals(eligible)) {
            cycle.profile = List.copyOf(eligible);
            cycle.remaining.clear();
        }
        if (cycle.remaining.isEmpty()) {
            cycle.remaining.addAll(eligible);
            Collections.shuffle(cycle.remaining);
            if (cycle.remaining.size() > 1 && cycle.remaining.get(0).equals(cycle.last))
                Collections.swap(cycle.remaining, 0, 1);
        }
        String next = cycle.remaining.remove(0);
        cycle.last = next;
        return next;
    }
}
