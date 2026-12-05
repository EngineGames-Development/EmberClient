package dev.ember.client.hud;

import dev.ember.client.config.EmberConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

import java.util.function.Function;

/** "Label: value" box. */
public class TextModule extends HudModule {
	private final String label;
	private final Function<Minecraft, String> value;

	public TextModule(String id, String name, String label, boolean on, int x, int y, Function<Minecraft, String> value) {
		super(id, name, on, x, y);
		this.label = label;
		this.value = value;
	}

	private String val(Minecraft mc) {
		try {
			return mc.player == null ? "-" : value.apply(mc);
		} catch (RuntimeException e) {
			return "?";
		}
	}

	@Override
	public int width(Minecraft mc) {
		return mc.font.width(label + " ") + mc.font.width(val(mc)) + PAD * 2;
	}

	@Override
	public int height(Minecraft mc) {
		return mc.font.lineHeight + PAD * 2 - 1;
	}

	@Override
	public void draw(GuiGraphicsExtractor g, Minecraft mc, int x, int y) {
		box(g, x, y, width(mc), height(mc));
		String l = label + " ";
		text(g, mc, l, x + PAD, y + PAD, EmberConfig.get().accentColor);
		text(g, mc, val(mc), x + PAD + mc.font.width(l), y + PAD, 0xFFFFFFFF);
	}
}
