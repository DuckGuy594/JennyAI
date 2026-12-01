package dev.jennyai;

/**
 * Medidores locais de uma NPC para um jogador. Tudo é escalar: nada aqui chama IA.
 * O desejo influencia apenas o clima, as indiretas e a escolha local; consentimento
 * continua sendo validado pelo SceneConsentManager.
 */
public final class NpcNeeds {
    public double energy = 70.0;
    public double social = 60.0;
    public double fun = 60.0;
    public double desire = 10.0;

    public long updatedAt = System.currentTimeMillis();
    public long lastSeenAt = 0L;
    public boolean met = false;
    /** Já viu o gesto de primeira interação (2.0.0); separado de met para migrar saves antigos. */
    public boolean firstMeetSeen = false;
    public String mode = "idle";

    public boolean hasAnchor = false;
    public double anchorX;
    public double anchorY;
    public double anchorZ;

    /** Casa da NPC para a rotina noturna; definida no primeiro encontro ou pelo comando /jennyai casa. */
    public boolean hasHome = false;
    public double homeX;
    public double homeY;
    public double homeZ;
    public String homeDimension = "";

    public long lastGreetAt = 0L;
    public long lastHintAt = 0L;
    public long lastActionAt = 0L;
    public long lastIntimacyAt = 0L;
    public long lastRoutineAt = 0L;
    public long lastVisitDay = -1L;
    public long lastVisitAt = 0L;
    /** Enquanto este instante não passar, a rotina não retoma depois de um "Levantar" explícito. */
    public long routineGraceUntil = 0L;

    public void tick(double minutes, double distance, boolean privatePlace, int level,
                     boolean sitting, boolean sleeping) {
        tick(minutes, distance, privatePlace, level, sitting, sleeping, System.currentTimeMillis());
    }

    /** Variante determinística: o relógio vem de fora para os testes. */
    public void tick(double minutes, double distance, boolean privatePlace, int level,
                     boolean sitting, boolean sleeping, long now) {
        if (minutes <= 0.0) return;

        energy -= 0.45 * minutes;
        if (sleeping) energy += 4.0 * minutes;
        else if (sitting) energy += 1.5 * minutes;

        social -= 0.50 * minutes;
        if (distance <= 8.0) social += 0.25 * minutes;

        fun -= 0.35 * minutes;
        if ("follow".equals(mode) || "come".equals(mode)) fun += 0.15 * minutes;

        if (privatePlace && distance <= 8.0 && level >= 1) {
            double proximity = Math.max(0.0, 1.0 - distance / 12.0);
            desire += (0.60 + 0.35 * level) * proximity * minutes;
        } else {
            desire -= 0.18 * minutes;
        }
        if (lastIntimacyAt > 0L && now - lastIntimacyAt < NpcActionGate.INTIMACY_COOLDOWN_MS) {
            desire -= 0.80 * minutes;
        }

        clamp();
        updatedAt = now;
    }

    public void addEnergy(double amount) {
        energy += amount;
        clamp();
    }

    public void addSocial(double amount) {
        social += amount;
        clamp();
    }

    public void addFun(double amount) {
        fun += amount;
        clamp();
    }

    public void addDesire(double amount) {
        desire += amount;
        clamp();
    }

    public void normalize() {
        if (mode == null || mode.isBlank()) mode = "idle";
        if (homeDimension == null) homeDimension = "";
        if (lastVisitDay == 0L && lastVisitAt == 0L) lastVisitDay = -1L;
        // Saves anteriores à 2.0.0 já tinham met=true; não repetir o gesto neles.
        if (met && !firstMeetSeen) firstMeetSeen = true;
        clamp();
        if (updatedAt <= 0L) updatedAt = System.currentTimeMillis();
        if (lastSeenAt <= 0L) lastSeenAt = updatedAt;
    }

    private void clamp() {
        energy = clamp(energy);
        social = clamp(social);
        fun = clamp(fun);
        desire = clamp(desire);
    }

    private static double clamp(double value) {
        return Math.max(0.0, Math.min(100.0, value));
    }
}
