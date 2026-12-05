package dev.ember.client.mixin;

import dev.ember.client.CpsTracker;
import dev.ember.client.Zoom;
import net.minecraft.client.Minecraft;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import org.lwjgl.glfw.GLFW;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MouseHandler.class)
public class MouseHandlerMixin {
	@Inject(method = "onButton", at = @At("HEAD"))
	private void ember$countClick(long window, MouseButtonInfo info, int action, CallbackInfo ci) {
		if (action == GLFW.GLFW_PRESS && Minecraft.getInstance().gui.screen() == null) {
			CpsTracker.click(info.button());
		}
	}

	@Inject(method = "onScroll", at = @At("HEAD"), cancellable = true)
	private void ember$zoomScroll(long window, double xOffset, double yOffset, CallbackInfo ci) {
		if (Zoom.onScroll(yOffset)) {
			ci.cancel();
		}
	}
}
