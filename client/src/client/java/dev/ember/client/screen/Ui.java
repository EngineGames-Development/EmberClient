package dev.ember.client.screen;

import dev.ember.client.config.EmberConfig;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/** Small drawing kit for Ember's custom screens: rounded rects, alpha, easing. */
public final class Ui {
	private Ui() {}

	public static int accent() { return EmberConfig.get().accentColor; }

	/** Multiply a color's alpha by a (0..1). */
	public static int alpha(int argb, float a) {
		int al = Math.round(((argb >>> 24) & 0xFF) * Math.clamp(a, 0f, 1f));
		return (al << 24) | (argb & 0xFFFFFF);
	}

	public static int withAlpha(int rgb, int a) { return (a << 24) | (rgb & 0xFFFFFF); }

	public static int mix(int c1, int c2, float t) {
		t = Math.clamp(t, 0f, 1f);
		int a = (int) (((c1 >>> 24) & 255) + ((((c2 >>> 24) & 255) - ((c1 >>> 24) & 255)) * t));
		int r = (int) (((c1 >> 16) & 255) + ((((c2 >> 16) & 255) - ((c1 >> 16) & 255)) * t));
		int g = (int) (((c1 >> 8) & 255) + ((((c2 >> 8) & 255) - ((c1 >> 8) & 255)) * t));
		int b = (int) ((c1 & 255) + (((c2 & 255) - (c1 & 255)) * t));
		return (a << 24) | (r << 16) | (g << 8) | b;
	}

	/** Filled rectangle with rounded corners (radius in pixels, small values look best). */
	public static void round(GuiGraphicsExtractor g, int x, int y, int w, int h, int r, int color) {
		if (w <= 0 || h <= 0) return;
		r = Math.min(r, Math.min(w, h) / 2);
		g.fill(x + r, y, x + w - r, y + h, color);
		for (int i = 0; i < r; i++) {
			// circle-ish inset for each row of the corner
			double dy = r - i - 0.5;
			int inset = (int) Math.round(r - Math.sqrt(Math.max(0, r * r - dy * dy)));
			g.fill(x + inset, y + i, x + r, y + i + 1, color);
			g.fill(x + w - r, y + i, x + w - inset, y + i + 1, color);
			g.fill(x + inset, y + h - i - 1, x + r, y + h - i, color);
			g.fill(x + w - r, y + h - i - 1, x + w - inset, y + h - i, color);
		}
		g.fill(x, y + r, x + r, y + h - r, color);
		g.fill(x + w - r, y + r, x + w, y + h - r, color);
	}

	/** Rounded rect with a 1px border. */
	public static void card(GuiGraphicsExtractor g, int x, int y, int w, int h, int r, int fill, int border) {
		round(g, x, y, w, h, r, border);
		round(g, x + 1, y + 1, w - 2, h - 2, Math.max(0, r - 1), fill);
	}

	/** Animated pill toggle. t = 0 (off) .. 1 (on). */
	public static void toggle(GuiGraphicsExtractor g, int x, int y, float t, float a) {
		int track = mix(0xFF3A3540, accent() | 0xFF000000, t);
		round(g, x, y, 20, 11, 5, alpha(track, a));
		int kx = x + 1 + Math.round(9 * ease(t));
		round(g, kx, y + 1, 9, 9, 4, alpha(0xFFFFFFFF, a));
	}

	public static void text(GuiGraphicsExtractor g, Font f, String s, int x, int y, int color, float a) {
		if (a < 0.05f) return;
		g.text(f, s, x, y, alpha(color, a), false);
	}

	public static void centered(GuiGraphicsExtractor g, Font f, String s, int cx, int y, int color, float a) {
		text(g, f, s, cx - f.width(s) / 2, y, color, a);
	}

	public static float ease(float t) {
		t = Math.clamp(t, 0f, 1f);
		return 1 - (float) Math.pow(1 - t, 3);
	}

	/** Frame-rate independent approach of current toward target. */
	public static float approach(float current, float target, float speed, float dt) {
		return current + (target - current) * (1 - (float) Math.exp(-speed * dt));
	}

	public static boolean in(double mx, double my, int x, int y, int w, int h) {
		return mx >= x && my >= y && mx < x + w && my < y + h;
	}
}
