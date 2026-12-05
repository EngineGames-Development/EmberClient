package dev.ember.client.mixin;

import dev.ember.client.Zoom;
import net.minecraft.client.Camera;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(Camera.class)
public class CameraMixin {
	@Inject(method = "calculateFov", at = @At("RETURN"), cancellable = true)
	private void ember$zoom(float partialTick, CallbackInfoReturnable<Float> cir) {
		float mult = Zoom.fovMultiplier();
		if (mult != 1.0f) {
			cir.setReturnValue(cir.getReturnValueF() * mult);
		}
	}
}
