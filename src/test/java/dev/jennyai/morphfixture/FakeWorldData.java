package dev.jennyai.morphfixture;

import java.util.Collection;
import java.util.List;

/** Fixture de teste: imita a lista de IDs do WorldDataManager do Pleasure Horizons. */
public final class FakeWorldData {
    private FakeWorldData() {}

    public static Collection<String> b(Object level) {
        return List.of("jenny", "ellie");
    }
}
