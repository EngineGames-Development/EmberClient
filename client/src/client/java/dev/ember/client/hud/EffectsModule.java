package dev.ember.client.hud;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.effect.MobEffectInstance;

import java.util.ArrayList;
import java.util.List;

public class EffectsModule extends HudModule {
	private static final String[] ROMAN = {"", " II", " III", " IV", " V", " VI", " VII", " VIII", " IX", " X"};

	public EffectsModule() {
		super("effects", "Potion Effects", true, 4, 300);
	}

	private List<String[]> rows(Minecraft mc) {
		List<String[]> out = new ArrayList<>();
		if (mc.player == null) return out;
		for (MobEffectInstance e : mc.player.getActiveEffects()) {
			int amp = e.getAmplifier();
			String name = e.getEffect().value().getDisplayName().getString()
					+ (amp < ROMAN.length ? ROMAN[amp] : " " + (amp + 1));
			String time;
			if (e.isInfiniteDuration()) time = "∞";
			else {
				int s = e.getDuration() / 20;
				time = String.format("%d:%02d", s / 60, s % 60);
			}
			out.add(new String[]{name, time, String.valueOf(e.getEffect().value().getColor())});
		}
		return out;
	}

	@Override
	public int width(Minecraft mc) {
		int w = mc.font.width("Potion Effects");
		for (String[] r : rows(mc)) w = Math.max(w, mc.font.width(r[0] + "  " + r[1]));
		return w + PAD * 2;
	}

	@Override
	public int height(Minecraft mc) {
		return Math.max(1, rows(mc).size()) * (mc.font.lineHeight + 2) + PAD * 2 - 2;
	}

	@Override
	public void draw(GuiGraphicsExtractor g, Minecraft mc, int x, int y) {
		List<String[]> rows = rows(mc);
		if (rows.isEmpty()) {
			if (mc.gui.screen() instanceof dev.ember.client.screen.HudEditorScreen) {
				box(g, x, y, width(mc), height(mc));
				text(g, mc, "Potion Effects", x + PAD, y + PAD, 0xFF888888);
			}
			return;
		}
		box(g, x, y, width(mc), height(mc));
		int ly = y + PAD;
		for (String[] r : rows) {
			text(g, mc, r[0], x + PAD, ly, 0xFF000000 | Integer.parseInt(r[2]));
			text(g, mc, r[1], x + width(mc) - PAD - mc.font.width(r[1]), ly, 0xFFFFFFFF);
			ly += mc.font.lineHeight + 2;
		}
	}
}
