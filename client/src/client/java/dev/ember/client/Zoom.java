package dev.ember.client;

import dev.ember.client.config.EmberConfig;
import net.minecraft.client.Minecraft;

/** Hold-to-zoom with optional smooth easing; scroll while zooming to change strength. */
public final class Zoom {
	private static double current = 1.0;
	private static long lastNanos = System.nanoTime();
	private static boolean wasZooming;

	private Zoom() {}

	public static boolean isZooming() {
		Minecraft mc = Minecraft.getInstance();
		return EmberClient.zoomKey != null && EmberClient.zoomKey.isDown() && mc.gui.screen() == null;
	}

	/** Called every frame from the FOV calculation; returns the factor to multiply FOV with. */
	public static float fovMultiplier() {
		EmberConfig cfg = EmberConfig.get();
		boolean z = isZooming();
		if (z != wasZooming) { wasZooming = z; Sounds.zoom(z); }
		double target = z ? Math.max(1.0, cfg.zoomFactor) : 1.0;
		long now = System.nanoTime();
		double dt = Math.min(0.1, (now - lastNanos) / 1_000_000_000.0);
		lastNanos = now;
		if (cfg.smoothZoom) {
			current += (target - current) * (1.0 - Math.exp(-dt * 14.0));
			if (Math.abs(current - target) < 0.001) current = target;
		} else {
			current = target;
		}
		return (float) (1.0 / current);
	}

	/** Returns true if the scroll was used for zoom. */
	public static boolean onScroll(double amount) {
		if (!isZooming() || amount == 0) return false;
		EmberConfig cfg = EmberConfig.get();
		cfg.zoomFactor = (float) Math.clamp(cfg.zoomFactor * (amount > 0 ? 1.2 : 1 / 1.2), 1.5, 50.0);
		return true;
	}
}
