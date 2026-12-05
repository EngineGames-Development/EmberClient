package dev.ember.client.hud;

import dev.ember.client.config.EmberConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/** A draggable HUD element. Position is stored in GUI-scaled pixels. */
public abstract class HudModule {
	public final String id;
	public final String name;
	private final boolean defEnabled;
	private final int defX, defY;

	protected HudModule(String id, String name, boolean defEnabled, int defX, int defY) {
		this.id = id;
		this.name = name;
		this.defEnabled = defEnabled;
		this.defX = defX;
		this.defY = defY;
	}

	public EmberConfig.ModuleState state() {
		return EmberConfig.get().state(id, defEnabled, defX, defY);
	}

	public boolean enabled() { return state().enabled; }

	public abstract int width(Minecraft mc);

	public abstract int height(Minecraft mc);

	/** Draw at (x, y). Called only when the player exists. */
	public abstract void draw(GuiGraphicsExtractor g, Minecraft mc, int x, int y);

	public int x(GuiGraphicsExtractor g, Minecraft mc) {
		return Math.clamp(state().x, 0, Math.max(0, (int) (g.guiWidth() / scale()) - width(mc)));
	}

	public int y(GuiGraphicsExtractor g, Minecraft mc) {
		return Math.clamp(state().y, 0, Math.max(0, (int) (g.guiHeight() / scale()) - height(mc)));
	}

	public static float scale() {
		return Math.clamp(EmberConfig.get().hudScale, 0.5f, 2.0f);
	}

	// --- shared drawing helpers ---
	protected static final int PAD = 3;

	protected static void box(GuiGraphicsExtractor g, int x, int y, int w, int h) {
		EmberConfig c = EmberConfig.get();
		if (!c.background) return;
		if (c.roundedHud) {
			dev.ember.client.screen.Ui.round(g, x, y, w, h, 3, 0x9A0E0B12);
			g.fill(x, y + 3, x + 1, y + h - 3, (c.accentColor & 0xFFFFFF) | 0xC0000000);
		} else {
			g.fill(x, y, x + w, y + h, 0x90000000);
		}
	}

	protected static void text(GuiGraphicsExtractor g, Minecraft mc, String s, int x, int y, int color) {
		g.text(mc.font, s, x, y, color, EmberConfig.get().textShadow);
	}
}
