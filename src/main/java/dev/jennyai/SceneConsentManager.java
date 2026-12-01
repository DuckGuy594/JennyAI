package dev.jennyai;

import java.util.HashMap;
import java.util.ArrayList;
import java.util.Map;
import java.util.UUID;

/** Consentimento temporário para iniciar uma cena do Pleasure Horizons. Não grava dados no mundo. */
public final class SceneConsentManager {
    public enum Direction { PLAYER_ASKED, JENNY_ASKED }
    public enum Result { CREATED, ALREADY_PENDING, NO_PENDING, WRONG_DIRECTION }

    private static final long TIMEOUT_MS = 60_000L;

    private record Pending(UUID jenny, Direction direction, boolean bothConsented, long expiresAt) {}
    private final Map<UUID, Pending> pendingByPlayer = new HashMap<>();

    public synchronized Result request(UUID player, UUID jenny, long now) {
        if (current(player, now) != null) return Result.ALREADY_PENDING;
        if (playerForJenny(jenny, now) != null) return Result.ALREADY_PENDING;
        pendingByPlayer.put(player, new Pending(jenny, Direction.PLAYER_ASKED, false, now + TIMEOUT_MS));
        return Result.CREATED;
    }

    public synchronized Result propose(UUID player, UUID jenny, long now) {
        if (current(player, now) != null) return Result.ALREADY_PENDING;
        if (playerForJenny(jenny, now) != null) return Result.ALREADY_PENDING;
        pendingByPlayer.put(player, new Pending(jenny, Direction.JENNY_ASKED, false, now + TIMEOUT_MS));
        return Result.CREATED;
    }

    /** Marca o consentimento da Jenny após a IA usar a função aceitar. */
    public synchronized Result consentFromJenny(UUID player, long now) {
        Pending p = current(player, now);
        if (p == null) return Result.NO_PENDING;
        if (p.direction != Direction.PLAYER_ASKED) return Result.WRONG_DIRECTION;
        pendingByPlayer.put(player, new Pending(p.jenny, p.direction, true, p.expiresAt));
        return Result.CREATED;
    }

    /** Marca o consentimento do jogador após responder sim à proposta da Jenny. */
    public synchronized Result consentFromPlayer(UUID player, long now) {
        Pending p = current(player, now);
        if (p == null) return Result.NO_PENDING;
        if (p.direction != Direction.JENNY_ASKED) return Result.WRONG_DIRECTION;
        pendingByPlayer.put(player, new Pending(p.jenny, p.direction, true, p.expiresAt));
        return Result.CREATED;
    }

    public synchronized boolean hasPlayerRequest(UUID player, long now) {
        Pending p = current(player, now);
        return p != null && p.direction == Direction.PLAYER_ASKED;
    }

    public synchronized boolean hasJennyProposal(UUID player, long now) {
        Pending p = current(player, now);
        return p != null && p.direction == Direction.JENNY_ASKED;
    }

    public synchronized UUID jennyForPlayer(UUID player, long now) {
        Pending p = current(player, now);
        return p == null ? null : p.jenny;
    }

    public synchronized UUID playerForJenny(UUID jenny, long now) {
        for (UUID player : new ArrayList<>(pendingByPlayer.keySet())) {
            Pending p = current(player, now);
            if (p != null && p.jenny.equals(jenny)) return player;
        }
        return null;
    }

    /** Consome uma única vez o consentimento mútuo; devolve Jenny apenas se ainda válido. */
    public synchronized UUID consumeReady(UUID player, long now) {
        Pending p = current(player, now);
        if (p == null || !p.bothConsented) return null;
        pendingByPlayer.remove(player);
        return p.jenny;
    }

    public synchronized Result decline(UUID player, long now) {
        Pending p = current(player, now);
        if (p == null) return Result.NO_PENDING;
        pendingByPlayer.remove(player);
        return Result.CREATED;
    }

    private Pending current(UUID player, long now) {
        Pending p = pendingByPlayer.get(player);
        if (p != null && now >= p.expiresAt) {
            pendingByPlayer.remove(player);
            return null;
        }
        return p;
    }
}
