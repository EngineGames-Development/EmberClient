package dev.ember.client.screen;

import dev.ember.client.Sounds;
import dev.ember.client.config.EmberConfig;
import dev.ember.client.hud.HudModule;
import dev.ember.client.hud.HudOverlay;
import dev.ember.client.hud.Modules;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

/** Drag HUD elements around with a grid and snap guides. Right-click hides an element. Esc goes back. */
public class HudEditorScreen extends Screen {
	private static final int SNAP = 6;
	private final Screen parent;
	private HudModule dragging;
	private double offX, offY;
	private GuiGraphicsExtractor lastG;
	private Integer guideX, guideY;
	private float fade;
	private long last = System.nanoTime();

	public HudEditorScreen(Screen parent) {
		super(Component.literal("Edit HUD"));
		this.parent = parent;
	}

	@Override
	public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
		g.fill(0, 0, width, height, 0x40000000);
		int grid = Ui.withAlpha(0xFFFFFF, (int) (14 * fade));
		for (int x = 0; x < width; x += 12) g.fill(x, 0, x + 1, height, grid);
		for (int y = 0; y < height; y += 12) g.fill(0, y, width, y + 1, grid);
		int mid = Ui.withAlpha(Ui.accent(), (int) (50 * fade));
		g.fill(width / 2, 0, width / 2 + 1, height, mid);
		g.fill(0, height / 2, width, height / 2 + 1, mid);
	}

	@Override
	public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
		super.extractRenderState(g, mouseX, mouseY, delta);
		long now = System.nanoTime();
		fade = Math.min(1, fade + (now - last) / 1e9f * 4);
		last = now;
		lastG = g;
		if (minecraft.player != null) HudOverlay.drawAll(g, minecraft);
		float sc = HudModule.scale();
		g.pose().pushMatrix();
		g.pose().scale(sc, sc);
		HudModule hover = null;
		for (HudModule m : Modules.ALL) {
			if (!m.enabled() || minecraft.player == null) continue;
			int x = m.x(g, minecraft), y = m.y(g, minecraft);
			boolean hot = m == dragging || (dragging == null && hit(m, mouseX / sc, mouseY / sc));
			if (hot) hover = m;
			g.outline(x - 2, y - 2, m.width(minecraft) + 4, m.height(minecraft) + 4,
					hot ? Ui.accent() : Ui.withAlpha(0xFFFFFF, (int) (70 * fade)));
		}
		g.pose().popMatrix();
		// snap guides
		int acc = Ui.accent();
		if (dragging != null) {
			if (guideX != null) g.fill(Math.round(guideX * sc), 0, Math.round(guideX * sc) + 1, height, acc);
			if (guideY != null) g.fill(0, Math.round(guideY * sc), width, Math.round(guideY * sc) + 1, acc);
		}
		// name tag of the hovered element
		if (hover != null) {
			String n = hover.name;
			int tw = font.width(n) + 10, tx = Math.min(width - tw - 4, mouseX + 10), ty = Math.max(4, mouseY - 18);
			Ui.round(g, tx, ty, tw, 14, 4, 0xF014111A);
			Ui.text(g, font, n, tx + 5, ty + 3, 0xFFFFFFFF, 1);
		}
		// help pill
		String help = "Drag to move • Right-click to hide • Esc to go back";
		int hw = font.width(help) + 16;
		Ui.round(g, (width - hw) / 2, height - 24, hw, 16, 6, Ui.alpha(0xE014111A, fade));
		Ui.centered(g, font, help, width / 2, height - 20, 0xFFE0D8D0, fade);
	}

	private boolean hit(HudModule m, double mx, double my) {
		if (lastG == null) return false;
		int x = m.x(lastG, minecraft), y = m.y(lastG, minecraft);
		return mx >= x && my >= y && mx < x + m.width(minecraft) && my < y + m.height(minecraft);
	}

	private HudModule at(MouseButtonEvent e) {
		if (minecraft.player == null) return null;
		double sc = HudModule.scale();
		for (int i = Modules.ALL.size() - 1; i >= 0; i--) {
			HudModule m = Modules.ALL.get(i);
			if (m.enabled() && hit(m, e.x() / sc, e.y() / sc)) return m;
		}
		return null;
	}

	@Override
	public boolean mouseClicked(MouseButtonEvent e, boolean doubleClick) {
		HudModule m = at(e);
		if (m != null && e.button() == 1) {
			m.state().enabled = false;
			Sounds.toggle(false);
			return true;
		}
		if (m != null && e.button() == 0) {
			dragging = m;
			offX = e.x() / HudModule.scale() - m.x(lastG, minecraft);
			offY = e.y() / HudModule.scale() - m.y(lastG, minecraft);
			Sounds.pick();
			return true;
		}
		return super.mouseClicked(e, doubleClick);
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent e, double dx, double dy) {
		if (dragging == null) return super.mouseDragged(e, dx, dy);
		float sc = HudModule.scale();
		int sw = (int) (width / sc), sh = (int) (height / sc);
		int w = dragging.width(minecraft), h = dragging.height(minecraft);
		int x = (int) Math.round(e.x() / sc - offX), y = (int) Math.round(e.y() / sc - offY);
		guideX = null;
		guideY = null;
		// snap to screen edges, center, and other elements' edges
		int[] xs = {0, sw / 2 - w / 2, sw - w};
		int[] ys = {0, sh / 2 - h / 2, sh - h};
		for (int c : xs) if (Math.abs(x - c) <= SNAP) { x = c; guideX = c == xs[1] ? sw / 2 : c == 0 ? 0 : sw; }
		for (int c : ys) if (Math.abs(y - c) <= SNAP) { y = c; guideY = c == ys[1] ? sh / 2 : c == 0 ? 0 : sh; }
		for (HudModule o : Modules.ALL) {
			if (o == dragging || !o.enabled()) continue;
			int ox = o.x(lastG, minecraft), oy = o.y(lastG, minecraft);
			if (guideX == null && Math.abs(x - ox) <= SNAP) { x = ox; guideX = ox; }
			if (guideY == null && Math.abs(y - (oy + o.height(minecraft) + 2)) <= SNAP) { y = oy + o.height(minecraft) + 2; guideY = y; }
		}
		var s = dragging.state();
		s.x = Math.clamp(x, 0, Math.max(0, sw - w));
		s.y = Math.clamp(y, 0, Math.max(0, sh - h));
		return true;
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent e) {
		if (dragging != null) {
			dragging = null;
			guideX = guideY = null;
			Sounds.drop();
			EmberConfig.save();
			return true;
		}
		return super.mouseReleased(e);
	}

	@Override
	public boolean isPauseScreen() { return false; }

	@Override
	public void onClose() {
		EmberConfig.save();
		Sounds.click();
		minecraft.setScreenAndShow(parent);
	}
}
