package dev.ember.client.screen;

import dev.ember.client.Fullbright;
import dev.ember.client.Sounds;
import dev.ember.client.config.EmberConfig;
import dev.ember.client.hud.HudModule;
import dev.ember.client.hud.Modules;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;

/**
 * Ember's custom-drawn menu: animated panel, sidebar tabs, module cards with toggle switches,
 * accent swatches and steppers. Everything is drawn by hand; no vanilla widgets.
 */
public class EmberMenuScreen extends Screen {
	static final int[] ACCENTS = {0xFFFF7A2E, 0xFFFF4F7B, 0xFFFF5FA2, 0xFFAB47BC, 0xFF5C7CFF, 0xFF2F9BFF, 0xFF26C6DA, 0xFF3DDC84, 0xFFFFC93C, 0xFFFFFFFF};
	private static final String[] TABS = {"HUD", "Visuals", "Zoom", "Layout"};
	private static final String[] TAB_ICONS = {"▦", "☀", "◎", "✛"};
	private static final Map<String, String> DESC = Map.ofEntries(
			Map.entry("fps", "Frames per second"), Map.entry("cps", "Clicks per second"),
			Map.entry("coords", "Your X Y Z position"), Map.entry("direction", "Compass facing"),
			Map.entry("ping", "Latency to the server"), Map.entry("speed", "Blocks per second"),
			Map.entry("clock", "Real-world time"), Map.entry("memory", "Java memory use"),
			Map.entry("biome", "Biome you're standing in"), Map.entry("server", "Server address"),
			Map.entry("keystrokes", "WASD, mouse and space"), Map.entry("effects", "Active potion effects"),
			Map.entry("armor", "Armor and held item durability"));

	private final Screen parent;
	private int tab;
	private float open, tabY, scroll, scrollTarget;
	private long last = System.nanoTime();
	private boolean closing;
	private final Map<String, Float> anim = new HashMap<>();
	private final List<Hit> hits = new ArrayList<>();
	private Object hovered;

	private record Hit(int x, int y, int w, int h, Object key, Runnable action) {}

	public EmberMenuScreen(Screen parent) {
		super(Component.literal("Ember Client"));
		this.parent = parent;
	}

	@Override
	protected void init() {
		Sounds.open();
	}

	// ---------------------------------------------------------------- layout
	private int pw() { return Math.min(width - 24, 430); }
	private int ph() { return Math.min(height - 24, 262); }
	private int px() { return (width - pw()) / 2; }
	private int py() { return (height - ph()) / 2; }
	private static final int SIDE = 96;

	@Override
	public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
		if (minecraft.level != null) extractBlurredBackground(g);
		float a = Ui.ease(open);
		g.fillGradient(0, 0, width, height, Ui.alpha(0xB0100A0E, a), Ui.alpha(0xD0050307, a));
	}

	@Override
	public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
		super.extractRenderState(g, mouseX, mouseY, delta);
		long now = System.nanoTime();
		float dt = Math.min(0.1f, (now - last) / 1e9f);
		last = now;
		open = closing ? Math.max(0, open - dt * 6) : Math.min(1, open + dt * 4);
		if (closing && open <= 0) { minecraft.setScreenAndShow(parent); return; }
		scroll = Ui.approach(scroll, scrollTarget, 18, dt);

		float a = Ui.ease(open);
		hits.clear();
		Object prevHover = hovered;
		hovered = null;

		int x = px(), y = py(), w = pw(), h = ph();
		float s = 0.92f + 0.08f * a;
		g.pose().pushMatrix();
		g.pose().translate(width / 2f, height / 2f);
		g.pose().scale(s, s);
		g.pose().translate(-width / 2f, -height / 2f + (1 - a) * 10);

		// panel + soft glow
		int acc = Ui.accent();
		Ui.round(g, x - 3, y - 3, w + 6, h + 6, 10, Ui.withAlpha(acc, (int) (40 * a)));
		Ui.card(g, x, y, w, h, 8, Ui.alpha(0xF014111A, a), Ui.alpha(0xFF2C2733, a));
		// sidebar
		Ui.round(g, x + 1, y + 1, SIDE, h - 2, 7, Ui.alpha(0xFF0F0D13, a));

		// logo
		Ui.round(g, x + 12, y + 14, 14, 14, 4, Ui.alpha(acc, a));
		Ui.centered(g, font, "✦", x + 19, y + 17, 0xFF1A0C04, a);
		Ui.text(g, font, "Ember", x + 32, y + 14, 0xFFF4EFE9, a);
		Ui.text(g, font, "client", x + 32, y + 24, 0xFF8C837C, a * .9f);

		// tabs with sliding highlight
		int ty0 = y + 46;
		tabY = Ui.approach(tabY == 0 ? ty0 : tabY, ty0 + tab * 24, 16, dt);
		Ui.round(g, x + 8, Math.round(tabY), SIDE - 16, 20, 5, Ui.alpha(0xFF241F2B, a));
		Ui.round(g, x + 8, Math.round(tabY) + 5, 2, 10, 1, Ui.alpha(acc, a));
		for (int i = 0; i < TABS.length; i++) {
			final int idx = i;
			int ty = ty0 + i * 24;
			boolean hov = Ui.in(mouseX, mouseY, x + 8, ty, SIDE - 16, 20);
			if (hov) hovered = "tab" + i;
			int col = i == tab ? 0xFFFFFFFF : hov ? 0xFFD8D0C8 : 0xFF8C837C;
			Ui.text(g, font, TAB_ICONS[i], x + 18, ty + 6, i == tab ? acc : col, a);
			Ui.text(g, font, TABS[i], x + 32, ty + 6, col, a);
			hits.add(new Hit(x + 8, ty, SIDE - 16, 20, "tab" + i, () -> {
				if (idx == 3) { Sounds.click(); minecraft.setScreenAndShow(new HudEditorScreen(this)); return; }
				if (tab != idx) { tab = idx; scroll = scrollTarget = 0; Sounds.click(); }
			}));
		}
		Ui.text(g, font, "v1.0", x + 14, y + h - 16, 0xFF5E5660, a);

		// content
		int cx = x + SIDE + 14, cy = y + 14, cw = w - SIDE - 28, ch = h - 28;
		Ui.text(g, font, title(), cx, cy, 0xFFF4EFE9, a);
		Ui.text(g, font, subtitle(), cx, cy + 11, 0xFF8C837C, a);
		int listY = cy + 28, listH = ch - 28;
		g.enableScissor(cx - 2, listY, cx + cw + 2, listY + listH);
		int contentH = switch (tab) {
			case 0 -> drawModules(g, cx, listY - Math.round(scroll), cw, mouseX, mouseY, listY, listH, a, dt);
			case 1 -> drawVisuals(g, cx, listY - Math.round(scroll), cw, mouseX, mouseY, listY, listH, a, dt);
			default -> drawZoom(g, cx, listY - Math.round(scroll), cw, mouseX, mouseY, listY, listH, a, dt);
		};
		g.disableScissor();
		maxScroll = Math.max(0, contentH - listH);
		if (maxScroll > 0) {
			int barH = Math.max(16, listH * listH / contentH);
			int barY = listY + Math.round((listH - barH) * (scroll / maxScroll));
			Ui.round(g, x + w - 7, barY, 3, barH, 1, Ui.alpha(0x60FFFFFF, a));
		}

		g.pose().popMatrix();
		Ui.centered(g, font, "Right Shift opens this menu • Esc closes", width / 2, height - 12, 0xFF6E6670, a);

		if (hovered != null && !hovered.equals(prevHover)) Sounds.hover();
	}

	private int maxScroll;

	private String title() { return switch (tab) { case 0 -> "HUD modules"; case 1 -> "Visuals"; default -> "Zoom"; }; }

	private String subtitle() {
		return switch (tab) {
			case 0 -> (int) Modules.ALL.stream().filter(HudModule::enabled).count() + " of " + Modules.ALL.size() + " enabled";
			case 1 -> "Colors, style and brightness";
			default -> "Hold C to zoom, scroll while zooming";
		};
	}

	private float animTo(String key, boolean on, float dt) {
		float v = anim.getOrDefault(key, on ? 1f : 0f);
		v = Ui.approach(v, on ? 1 : 0, 14, dt);
		anim.put(key, v);
		return v;
	}

	private boolean visible(int y, int h, int listY, int listH) { return y + h > listY && y < listY + listH; }

	// ---------------------------------------------------------------- tabs
	private int drawModules(GuiGraphicsExtractor g, int x, int y, int w, int mx, int my, int listY, int listH, float a, float dt) {
		int gap = 6, colW = (w - gap) / 2, cardH = 32;
		int i = 0;
		for (HudModule m : Modules.ALL) {
			int cxp = x + (i % 2) * (colW + gap), cyp = y + (i / 2) * (cardH + gap);
			i++;
			if (!visible(cyp, cardH, listY, listH)) { animTo(m.id, m.enabled(), dt); continue; }
			boolean hov = Ui.in(mx, my, cxp, cyp, colW, cardH) && my >= listY && my < listY + listH;
			if (hov) hovered = m;
			float t = animTo(m.id, m.enabled(), dt), hv = animTo("h" + m.id, hov, dt);
			int fill = Ui.mix(0xFF1C1822, 0xFF26202D, hv);
			int border = Ui.mix(0xFF2C2733, Ui.accent() | 0xFF000000, t * 0.55f + hv * 0.2f);
			Ui.card(g, cxp, cyp, colW, cardH, 6, Ui.alpha(fill, a), Ui.alpha(border, a));
			Ui.text(g, font, m.name, cxp + 8, cyp + 7, 0xFFF4EFE9, a);
			String d = DESC.getOrDefault(m.id, "");
			while (font.width(d) > colW - 40 && d.length() > 3) d = d.substring(0, d.length() - 4) + "…";
			Ui.text(g, font, d, cxp + 8, cyp + 19, 0xFF8C837C, a);
			Ui.toggle(g, cxp + colW - 28, cyp + 11, t, a);
			hits.add(new Hit(cxp, cyp, colW, cardH, m, () -> {
				m.state().enabled = !m.state().enabled;
				Sounds.toggle(m.state().enabled);
			}));
		}
		return ((i + 1) / 2) * (cardH + gap);
	}

	private int row(GuiGraphicsExtractor g, int x, int y, int w, String label, String hint, int mx, int my, int listY, int listH, float a, float dt) {
		boolean hov = Ui.in(mx, my, x, y, w, 30) && my >= listY && my < listY + listH;
		if (hov) hovered = label;
		float hv = animTo("r" + label, hov, dt);
		Ui.card(g, x, y, w, 30, 6, Ui.alpha(Ui.mix(0xFF1C1822, 0xFF26202D, hv), a), Ui.alpha(0xFF2C2733, a));
		Ui.text(g, font, label, x + 8, y + 6, 0xFFF4EFE9, a);
		Ui.text(g, font, hint, x + 8, y + 17, 0xFF8C837C, a);
		return 36;
	}

	private int toggleRow(GuiGraphicsExtractor g, int x, int y, int w, String label, String hint, BooleanSupplier get, Runnable flip,
			int mx, int my, int listY, int listH, float a, float dt) {
		int h = row(g, x, y, w, label, hint, mx, my, listY, listH, a, dt);
		Ui.toggle(g, x + w - 28, y + 10, animTo("t" + label, get.getAsBoolean(), dt), a);
		hits.add(new Hit(x, y, w, 30, label, () -> { flip.run(); Sounds.toggle(get.getAsBoolean()); }));
		return h;
	}

	private int stepper(GuiGraphicsExtractor g, int x, int y, int w, String label, String hint, String value, Runnable minus, Runnable plus,
			int mx, int my, int listY, int listH, float a, float dt) {
		int h = row(g, x, y, w, label, hint, mx, my, listY, listH, a, dt);
		int bx = x + w - 70;
		for (int k = 0; k < 2; k++) {
			int bxx = k == 0 ? bx : bx + 52;
			boolean hov = Ui.in(mx, my, bxx, y + 8, 14, 14);
			Ui.round(g, bxx, y + 8, 14, 14, 4, Ui.alpha(hov ? Ui.accent() : 0xFF332D3A, a));
			Ui.centered(g, font, k == 0 ? "-" : "+", bxx + 7, y + 11, hov ? 0xFF1A0C04 : 0xFFFFFFFF, a);
			Runnable r = k == 0 ? minus : plus;
			hits.add(new Hit(bxx, y + 8, 14, 14, label + k, () -> { r.run(); Sounds.click(); }));
		}
		Ui.centered(g, font, value, bx + 33, y + 11, 0xFFFFFFFF, a);
		return h;
	}

	private int drawVisuals(GuiGraphicsExtractor g, int x, int y, int w, int mx, int my, int listY, int listH, float a, float dt) {
		EmberConfig c = EmberConfig.get();
		int y0 = y;
		// accent swatches
		y += row(g, x, y, w, "Accent color", "Used across the HUD and menus", mx, my, listY, listH, a, dt) - 36;
		int sx = x + w - 8 - ACCENTS.length * 13;
		for (int i = 0; i < ACCENTS.length; i++) {
			int col = ACCENTS[i], bx = sx + i * 13;
			boolean on = c.accentColor == col, hov = Ui.in(mx, my, bx, y + 10, 11, 11);
			if (on) Ui.round(g, bx - 2, y + 8, 15, 15, 5, Ui.alpha(0xFFFFFFFF, a));
			Ui.round(g, bx, y + 10, 11, 11, 4, Ui.alpha(col, a * (hov || on ? 1 : .85f)));
			hits.add(new Hit(bx - 1, y + 9, 13, 13, "sw" + i, () -> { c.accentColor = col; Sounds.pick(); }));
		}
		y += 36;
		y += toggleRow(g, x, y, w, "Fullbright", "See in the dark (G)", () -> c.fullbright, Fullbright::toggle, mx, my, listY, listH, a, dt);
		y += toggleRow(g, x, y, w, "Text shadow", "Shadow behind HUD text", () -> c.textShadow, () -> c.textShadow = !c.textShadow, mx, my, listY, listH, a, dt);
		y += toggleRow(g, x, y, w, "Backgrounds", "Dark boxes behind HUD elements", () -> c.background, () -> c.background = !c.background, mx, my, listY, listH, a, dt);
		y += toggleRow(g, x, y, w, "Rounded HUD", "Soft corners and an accent edge", () -> c.roundedHud, () -> c.roundedHud = !c.roundedHud, mx, my, listY, listH, a, dt);
		y += toggleRow(g, x, y, w, "UI sounds", "Clicks and chimes in Ember menus", () -> c.uiSounds, () -> c.uiSounds = !c.uiSounds, mx, my, listY, listH, a, dt);
		y += stepper(g, x, y, w, "HUD scale", "Size of all HUD elements", Math.round(c.hudScale * 100) + "%",
				() -> c.hudScale = Math.max(0.5f, Math.round((c.hudScale - 0.1f) * 10) / 10f),
				() -> c.hudScale = Math.min(2.0f, Math.round((c.hudScale + 0.1f) * 10) / 10f), mx, my, listY, listH, a, dt);
		return y - y0;
	}

	private int drawZoom(GuiGraphicsExtractor g, int x, int y, int w, int mx, int my, int listY, int listH, float a, float dt) {
		EmberConfig c = EmberConfig.get();
		int y0 = y;
		y += toggleRow(g, x, y, w, "Smooth zoom", "Ease in and out", () -> c.smoothZoom, () -> c.smoothZoom = !c.smoothZoom, mx, my, listY, listH, a, dt);
		y += stepper(g, x, y, w, "Zoom strength", "How far zoom magnifies", String.format("%.1fx", c.zoomFactor),
				() -> c.zoomFactor = Math.max(1.5f, c.zoomFactor - 0.5f), () -> c.zoomFactor = Math.min(50f, c.zoomFactor + 0.5f),
				mx, my, listY, listH, a, dt);
		return y - y0;
	}

	// ---------------------------------------------------------------- input
	@Override
	public boolean mouseClicked(MouseButtonEvent e, boolean doubleClick) {
		if (e.button() != 0 || open < 0.6f) return super.mouseClicked(e, doubleClick);
		// hits are in panel space (scaled around the screen center); undo the scale
		float s = 0.92f + 0.08f * Ui.ease(open);
		double mx = (e.x() - width / 2.0) / s + width / 2.0, my = (e.y() - height / 2.0) / s + height / 2.0;
		for (int i = hits.size() - 1; i >= 0; i--) {
			Hit h = hits.get(i);
			if (Ui.in(mx, my, h.x, h.y, h.w, h.h)) { h.action.run(); return true; }
		}
		return super.mouseClicked(e, doubleClick);
	}

	@Override
	public boolean mouseScrolled(double mx, double my, double sx, double sy) {
		scrollTarget = Math.clamp(scrollTarget - (float) sy * 24, 0, maxScroll);
		return true;
	}

	@Override
	public boolean keyPressed(KeyEvent e) {
		if (e.key() >= GLFW.GLFW_KEY_1 && e.key() <= GLFW.GLFW_KEY_3) { tab = e.key() - GLFW.GLFW_KEY_1; scroll = scrollTarget = 0; Sounds.click(); return true; }
		return super.keyPressed(e);
	}

	@Override
	public boolean isPauseScreen() { return false; }

	@Override
	public void onClose() {
		if (closing) return;
		closing = true;
		EmberConfig.save();
		Sounds.close();
	}
}
