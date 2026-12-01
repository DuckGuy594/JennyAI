package dev.jennyai.mixin;

import dev.jennyai.PleasureHorizonsBridge;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Pseudo;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import java.util.List;

/** Adds JennyAI's rig-specific consensual scenes to the native PH scene catalog. */
@Pseudo
@Mixin(
        targets = {
                "com.sandymandy.pleasurehorizons.bo", // Lucy
                "com.sandymandy.pleasurehorizons.bp", // Mika
                "com.sandymandy.pleasurehorizons.br", // Slime Girl
                "com.sandymandy.pleasurehorizons.bm"  // CustomGirlEntity: Bia, Galath e demais addons
        },
        remap = false
)
public abstract class PleasureHorizonsSceneCatalogMixin {

    @Inject(method = "O()Ljava/util/List;", at = @At("RETURN"), cancellable = true, remap = false)
    private void jennyai$appendConsensualScenes(CallbackInfoReturnable<List<?>> cir) {
        List<?> original = cir.getReturnValue();
        if (original == null) return;
        cir.setReturnValue(PleasureHorizonsBridge.extendSceneCatalog(this, original));
    }
}