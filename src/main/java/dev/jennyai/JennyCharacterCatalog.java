package dev.jennyai;

import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;

import java.util.List;
import java.util.Optional;

/** Identidades reconhecidas do elenco de personagens do Pleasure Horizons. */
public final class JennyCharacterCatalog {
    public record Definition(String id, String displayName, String entityType, String masterGirlId) {}

    private static final List<Definition> CHARACTERS = List.of(
            new Definition("jenny", "Jenny", "pleasurehorizons:custom_girl", "jenny"),
            new Definition("mika", "Mika", "pleasurehorizons:mika", null),
            new Definition("lucy", "Lucy", "pleasurehorizons:lucy", null),
            new Definition("bia", "Bia", "pleasurehorizons:custom_girl", "bia"),
            new Definition("slime", "Slime Girl", "pleasurehorizons:slime", null),
            new Definition("galath", "Galath", "pleasurehorizons:custom_girl", "galath")
    );

    private JennyCharacterCatalog() {}

    public static List<Definition> all() {
        return CHARACTERS;
    }

    public static Optional<Definition> byId(String id) {
        if (id == null) return Optional.empty();
        return CHARACTERS.stream().filter(character -> character.id().equalsIgnoreCase(id.trim())).findFirst();
    }

    public static Optional<Definition> fromEntity(LivingEntity entity) {
        if (entity == null) return Optional.empty();
        String entityType = BuiltInRegistries.ENTITY_TYPE.getKey(entity.getType()).toString();
        for (Definition character : CHARACTERS) {
            if (!character.entityType().equals(entityType)) continue;
            if (character.masterGirlId() == null) return Optional.of(character);
            if (character.masterGirlId().equalsIgnoreCase(masterGirlId(entity))) return Optional.of(character);
        }
        return Optional.empty();
    }

    private static String masterGirlId(Entity entity) {
        CompoundTag data = new CompoundTag();
        entity.saveWithoutId(data);
        return data.getString("MasterGirlID");
    }
}
