package dev.jennyai;

/**
 * Retrato imutável de um instante para avaliar os gates do menu. É Java puro:
 * não conhece Minecraft, entidades, servidor ou rede, então pode ser testado
 * sem iniciar o jogo.
 */
public record ActionContext(
        int relationshipLevel,
        boolean proposalPending,
        boolean scenesEnabled,
        boolean inScene,
        boolean sleeping,
        double distanceSquared,
        long now,
        long lastIntimacyAt,
        boolean privatePlace,
        double desire,
        boolean sceneInvitePending,
        int giftPoints,
        boolean posesAvailable) {

    public static Builder builder() {
        return new Builder();
    }

    public static final class Builder {
        private int relationshipLevel;
        private boolean proposalPending;
        private boolean scenesEnabled;
        private boolean inScene;
        private boolean sleeping;
        private double distanceSquared;
        private long now;
        private long lastIntimacyAt;
        private boolean privatePlace;
        private double desire;
        private boolean sceneInvitePending;
        private int giftPoints;
        private boolean posesAvailable = true;

        private Builder() {
        }

        public Builder relationshipLevel(int value) {
            this.relationshipLevel = value;
            return this;
        }

        public Builder proposalPending(boolean value) {
            this.proposalPending = value;
            return this;
        }

        public Builder scenesEnabled(boolean value) {
            this.scenesEnabled = value;
            return this;
        }

        public Builder inScene(boolean value) {
            this.inScene = value;
            return this;
        }

        public Builder sleeping(boolean value) {
            this.sleeping = value;
            return this;
        }

        public Builder distanceSquared(double value) {
            this.distanceSquared = value;
            return this;
        }

        public Builder now(long value) {
            this.now = value;
            return this;
        }

        public Builder lastIntimacyAt(long value) {
            this.lastIntimacyAt = value;
            return this;
        }

        public Builder privatePlace(boolean value) {
            this.privatePlace = value;
            return this;
        }

        public Builder desire(double value) {
            this.desire = value;
            return this;
        }

        public Builder sceneInvitePending(boolean value) {
            this.sceneInvitePending = value;
            return this;
        }

        public Builder giftPoints(int value) {
            this.giftPoints = value;
            return this;
        }

        public Builder posesAvailable(boolean value) {
            this.posesAvailable = value;
            return this;
        }

        public ActionContext build() {
            return new ActionContext(relationshipLevel, proposalPending, scenesEnabled, inScene, sleeping,
                    distanceSquared, now, lastIntimacyAt, privatePlace, desire, sceneInvitePending, giftPoints,
                    posesAvailable);
        }
    }
}
