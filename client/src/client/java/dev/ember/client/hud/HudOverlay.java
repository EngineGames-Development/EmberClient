package dev.ember.client.hud;

import dev.ember.client.screen.HudEditorScreen;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElement;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

public class HudOverlay implements HudElement {
	@Override
	public void extractRenderState(GuiGraphicsExtractor g, DeltaTracker delta) {
		Minecraft mc = Minecraft.getInstance();
		if (mc.player == null) return;
		if (mc.gui.screen() instanceof HudEditorScreen) return; // the editor draws its own copy
		drawAll(g, mc);
	}

	public static void drawAll(GuiGraphicsExtractor g, Minecraft mc) {
		float s = HudModule.scale();
		g.pose().pushMatrix();
		g.pose().scale(s, s);
		for (HudModule m : Modules.ALL) {
			if (m.enabled()) m.draw(g, mc, m.x(g, mc), m.y(g, mc));
		}
		g.pose().popMatrix();
	}
}
