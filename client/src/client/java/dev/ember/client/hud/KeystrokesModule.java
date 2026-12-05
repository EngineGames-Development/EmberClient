package dev.ember.client.hud;

import dev.ember.client.CpsTracker;
import dev.ember.client.config.EmberConfig;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

public class KeystrokesModule extends HudModule {
	private static final int K = 22, GAP = 2;

	public KeystrokesModule() {
		super("keystrokes", "Keystrokes", true, 4, 110);
	}

	@Override public int width(Minecraft mc) { return K * 3 + GAP * 2; }

	@Override public int height(Minecraft mc) { return K * 3 + GAP * 3 + 10; }

	@Override
	public void draw(GuiGraphicsExtractor g, Minecraft mc, int x, int y) {
		var o = mc.options;
		key(g, mc, o.keyUp, "W", x + K + GAP, y, K, K);
		key(g, mc, o.keyLeft, "A", x, y + K + GAP, K, K);
		key(g, mc, o.keyDown, "S", x + K + GAP, y + K + GAP, K, K);
		key(g, mc, o.keyRight, "D", x + (K + GAP) * 2, y + K + GAP, K, K);
		int half = (width(mc) - GAP) / 2;
		int my = y + (K + GAP) * 2;
		key(g, mc, o.keyAttack, "LMB " + CpsTracker.left(), x, my, half, K);
		key(g, mc, o.keyUse, "RMB " + CpsTracker.right(), x + half + GAP, my, half, K);
		key(g, mc, o.keyJump, "———", x, my + K + GAP, width(mc), 10);
	}

	private static void key(GuiGraphicsExtractor g, Minecraft mc, KeyMapping km, String label, int x, int y, int w, int h) {
		boolean down = km.isDown();
		int accent = EmberConfig.get().accentColor;
		g.fill(x, y, x + w, y + h, down ? (0xC0000000 | (accent & 0xFFFFFF)) : 0x90000000);
		int tw = mc.font.width(label);
		text(g, mc, label, x + (w - tw) / 2, y + (h - mc.font.lineHeight) / 2 + 1, down ? 0xFF000000 : 0xFFFFFFFF);
	}
}
