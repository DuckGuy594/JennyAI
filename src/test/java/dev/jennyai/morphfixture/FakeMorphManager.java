package dev.jennyai.morphfixture;

/** Fixture de teste: imita a forma do PlayerMorphManager do Pleasure Horizons. */
public final class FakeMorphManager {
    public static String current = "";

    private FakeMorphManager() {}

    public static void a(Object player, String id) {
        current = id;
    }

    public static String a(Object player) {
        return current;
    }

    public static void d(Object player) {
        current = "";
    }
}
