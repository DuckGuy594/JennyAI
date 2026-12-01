package dev.jennyai;

/**
 * Relógio local da rotina das NPCs. A janela de sono usa o tempo do mundo
 * (0..23999 ticks) e pode atravessar a meia-noite, sem depender de IA.
 */
public final class NpcRoutine {
    public static final int DEFAULT_SLEEP_TIME = 13000;
    public static final int DEFAULT_WAKE_TIME = 23000;
    private static final int DAY_LENGTH = 24000;

    private NpcRoutine() {
    }

    /** Verdadeiro quando o horário atual está dentro da janela de sono. */
    public static boolean isSleepWindow(long dayTime, int sleepTime, int wakeTime) {
        int sleep = Math.floorMod(sleepTime, DAY_LENGTH);
        int wake = Math.floorMod(wakeTime, DAY_LENGTH);
        if (sleep == wake) return false;
        int now = (int) Math.floorMod(dayTime, (long) DAY_LENGTH);
        if (sleep < wake) return now >= sleep && now < wake;
        return now >= sleep || now < wake;
    }

    /** Verdadeiro quando o horário atual já saiu da janela de sono. */
    public static boolean isAwakeWindow(long dayTime, int sleepTime, int wakeTime) {
        return !isSleepWindow(dayTime, sleepTime, wakeTime);
    }

    /** Verdadeiro quando o horário está dentro da janela [start, start + window], com wrap. */
    public static boolean isWithinWindow(long timeOfDay, int start, int window) {
        int now = (int) Math.floorMod(timeOfDay, (long) DAY_LENGTH);
        int begin = Math.floorMod(start, DAY_LENGTH);
        int delta = Math.floorMod(now - begin, DAY_LENGTH);
        return delta <= Math.max(0, window);
    }
}
