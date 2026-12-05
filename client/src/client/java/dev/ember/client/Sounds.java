package dev.ember.client;

import dev.ember.client.config.EmberConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.sounds.SoundEvents;

/** Soft UI sounds built from vanilla sound events. Toggle with the "UI sounds" setting. */
public final class Sounds {
	private Sounds() {}

	private static boolean on() { return EmberConfig.get().uiSounds; }

	private static void play(SimpleSoundInstance s) {
		if (on()) Minecraft.getInstance().getSoundManager().play(s);
	}

	public static void click() { play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK.value(), 1.6f, 0.25f)); }

	public static void hover() { play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK.value(), 2.0f, 0.06f)); }

	public static void toggle(boolean enabled) {
		play(SimpleSoundInstance.forUI(SoundEvents.NOTE_BLOCK_PLING.value(), enabled ? 1.6f : 1.1f, 0.35f));
	}

	public static void open() { play(SimpleSoundInstance.forUI(SoundEvents.AMETHYST_BLOCK_CHIME, 1.4f, 0.6f)); }

	public static void close() { play(SimpleSoundInstance.forUI(SoundEvents.AMETHYST_BLOCK_CHIME, 0.9f, 0.4f)); }

	public static void pick() { play(SimpleSoundInstance.forUI(SoundEvents.ITEM_PICKUP, 1.5f, 0.3f)); }

	public static void drop() { play(SimpleSoundInstance.forUI(SoundEvents.ITEM_PICKUP, 0.9f, 0.3f)); }

	public static void zoom(boolean in) { play(SimpleSoundInstance.forUI(SoundEvents.NOTE_BLOCK_BELL.value(), in ? 1.8f : 1.3f, 0.12f)); }
}
