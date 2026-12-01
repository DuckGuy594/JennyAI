package dev.jennyai;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.slf4j.LoggerFactory;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NpcStateManagerTest {
    @TempDir
    Path worldRoot;

    private Path stateFile() {
        return worldRoot.resolve("data").resolve("jennyai-npc-state.json");
    }

    private JsonObject savedJson() throws Exception {
        return JsonParser.parseString(Files.readString(stateFile())).getAsJsonObject();
    }

    @Test
    void legacySchemaIsMigratedAndLastSeenComesFromUpdatedAt() throws Exception {
        long now = System.currentTimeMillis();
        long updatedAt = now - 5_000L;
        UUID player = UUID.randomUUID();
        Files.createDirectories(stateFile().getParent());
        Files.writeString(stateFile(), """
                {"players":{"%s":{"jenny":{"energy":42.0,"updatedAt":%d}}}}
                """.formatted(player, updatedAt));

        NpcStateManager manager = NpcStateManager.load(
                LoggerFactory.getLogger(NpcStateManagerTest.class), worldRoot, now);
        manager.save();

        JsonObject root = savedJson();
        assertEquals(NpcStateManager.SCHEMA_VERSION, root.get("schemaVersion").getAsInt());
        JsonObject needs = root.getAsJsonObject("players")
                .getAsJsonObject(player.toString())
                .getAsJsonObject("jenny");
        assertEquals(updatedAt, needs.get("lastSeenAt").getAsLong());
        assertEquals(42.0, needs.get("energy").getAsDouble());
    }

    @Test
    void entriesOlderThanTheLimitArePrunedOnLoad() throws Exception {
        long now = System.currentTimeMillis();
        long old = now - NpcStateManager.MAX_AGE_MS - 60_000L;
        UUID stalePlayer = UUID.randomUUID();
        UUID activePlayer = UUID.randomUUID();
        Files.createDirectories(stateFile().getParent());
        Files.writeString(stateFile(), """
                {"schemaVersion":2,"players":{
                  "%s":{"jenny":{"updatedAt":%d,"lastSeenAt":%d}},
                  "%s":{"jenny":{"updatedAt":%d,"lastSeenAt":%d}}
                }}
                """.formatted(stalePlayer, old, old, activePlayer, now - 1_000L, now - 1_000L));

        NpcStateManager manager = NpcStateManager.load(
                LoggerFactory.getLogger(NpcStateManagerTest.class), worldRoot, now);
        manager.save();

        JsonObject players = savedJson().getAsJsonObject("players");
        assertFalse(players.has(stalePlayer.toString()));
        assertTrue(players.has(activePlayer.toString()));
    }

    @Test
    void invalidPlayerIdsAreIgnoredWithoutLosingValidEntries() throws Exception {
        long now = System.currentTimeMillis();
        UUID player = UUID.randomUUID();
        Files.createDirectories(stateFile().getParent());
        Files.writeString(stateFile(), """
                {"schemaVersion":2,"players":{
                  "nao-e-um-uuid":{"jenny":{"updatedAt":%d,"lastSeenAt":%d}},
                  "%s":{"jenny":{"updatedAt":%d,"lastSeenAt":%d}}
                }}
                """.formatted(now, now, player, now, now));

        NpcStateManager manager = NpcStateManager.load(
                LoggerFactory.getLogger(NpcStateManagerTest.class), worldRoot, now);
        manager.save();

        JsonObject players = savedJson().getAsJsonObject("players");
        assertFalse(players.has("nao-e-um-uuid"));
        assertTrue(players.has(player.toString()));
    }

    @Test
    void homeFieldsSurviveSaveAndReload() throws Exception {
        long now = System.currentTimeMillis();
        UUID player = UUID.randomUUID();

        NpcStateManager first = NpcStateManager.load(
                LoggerFactory.getLogger(NpcStateManagerTest.class), worldRoot, now);
        NpcNeeds needs = first.get(player, "jenny");
        needs.hasHome = true;
        needs.homeX = 12.5;
        needs.homeY = 64.0;
        needs.homeZ = -3.5;
        needs.homeDimension = "minecraft:overworld";
        first.save();

        NpcStateManager second = NpcStateManager.load(
                LoggerFactory.getLogger(NpcStateManagerTest.class), worldRoot, now + 1_000L);
        NpcNeeds loaded = second.get(player, "jenny");
        assertTrue(loaded.hasHome);
        assertEquals(12.5, loaded.homeX, 1e-9);
        assertEquals(64.0, loaded.homeY, 1e-9);
        assertEquals(-3.5, loaded.homeZ, 1e-9);
        assertEquals("minecraft:overworld", loaded.homeDimension);
    }

    @Test
    void legacyMetMigratesToFirstMeetSeenAndPersists() throws Exception {
        long now = System.currentTimeMillis();
        UUID player = UUID.randomUUID();
        Files.createDirectories(stateFile().getParent());
        Files.writeString(stateFile(), """
                {"schemaVersion":2,"players":{"%s":{"jenny":{"met":true,"updatedAt":%d,"lastSeenAt":%d}}}}
                """.formatted(player, now, now));

        NpcStateManager manager = NpcStateManager.load(
                LoggerFactory.getLogger(NpcStateManagerTest.class), worldRoot, now);
        assertTrue(manager.get(player, "jenny").firstMeetSeen);
        manager.save();

        JsonObject needs = savedJson().getAsJsonObject("players")
                .getAsJsonObject(player.toString())
                .getAsJsonObject("jenny");
        assertTrue(needs.get("firstMeetSeen").getAsBoolean());
    }
}
