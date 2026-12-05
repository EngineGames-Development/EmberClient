package dev.ember.client;

import dev.ember.client.config.EmberConfig;
import dev.ember.client.mixin.OptionInstanceAccessor;
import net.minecraft.client.Minecraft;

public final class Fullbright {
	private static Double savedGamma;

	private Fullbright() {}

	public static void toggle() {
		EmberConfig.get().fullbright = !EmberConfig.get().fullbright;
		apply();
		EmberConfig.save();
	}

	/** Pushes the current setting into the game's gamma option. */
	public static void apply() {
		var gamma = Minecraft.getInstance().options.gamma();
		if (EmberConfig.get().fullbright) {
			if (savedGamma == null) savedGamma = Math.min(1.0, gamma.get());
			((OptionInstanceAccessor) (Object) gamma).ember$setRawValue(16.0);
		} else if (savedGamma != null) {
			((OptionInstanceAccessor) (Object) gamma).ember$setRawValue(savedGamma);
			savedGamma = null;
		}
	}
}
