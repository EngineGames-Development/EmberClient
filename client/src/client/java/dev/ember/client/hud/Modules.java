package dev.ember.client.hud;

import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.PlayerInfo;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

public final class Modules {
	public static final List<HudModule> ALL = new ArrayList<>();
	private static double speed, lastX, lastZ;
	private static boolean hasLast;
	private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm");

	private Modules() {}

	public static void init() {
		ALL.add(new TextModule("fps", "FPS", "FPS", true, 4, 4, mc -> String.valueOf(mc.getFps())));
		ALL.add(new TextModule("cps", "CPS", "CPS", false, 4, 20,
				mc -> dev.ember.client.CpsTracker.left() + " | " + dev.ember.client.CpsTracker.right()));
		ALL.add(new TextModule("coords", "Coordinates", "XYZ", true, 4, 36, mc -> String.format("%d %d %d",
				(int) Math.floor(mc.player.getX()), (int) Math.floor(mc.player.getY()), (int) Math.floor(mc.player.getZ()))));
		ALL.add(new TextModule("direction", "Direction", "Facing", true, 4, 52,
				mc -> cap(mc.player.getDirection().getName()) + " (" + facingAxis(mc) + ")"));
		ALL.add(new TextModule("ping", "Ping", "Ping", true, 4, 68, Modules::ping));
		ALL.add(new TextModule("speed", "Speed", "Speed", false, 4, 84, mc -> String.format("%.2f b/s", speed)));
		ALL.add(new TextModule("clock", "Clock", "Time", false, 4, 100, mc -> LocalTime.now().format(CLOCK)));
		ALL.add(new TextModule("memory", "Memory", "RAM", false, 4, 116, mc -> {
			Runtime r = Runtime.getRuntime();
			long used = (r.totalMemory() - r.freeMemory()) >> 20, max = r.maxMemory() >> 20;
			return used + "/" + max + " MB (" + (used * 100 / max) + "%)";
		}));
		ALL.add(new TextModule("biome", "Biome", "Biome", false, 4, 132, mc -> mc.level.getBiome(mc.player.blockPosition())
				.unwrapKey().map(k -> pretty(k.identifier().getPath())).orElse("?")));
		ALL.add(new TextModule("server", "Server", "Server", false, 4, 148, mc ->
				mc.getCurrentServer() != null ? mc.getCurrentServer().ip : (mc.hasSingleplayerServer() ? "Singleplayer" : "-")));
		ALL.add(new KeystrokesModule());
		ALL.add(new EffectsModule());
		ALL.add(new ArmorModule());
	}

	public static void tick(Minecraft mc) {
		if (mc.player == null) { hasLast = false; return; }
		double x = mc.player.getX(), z = mc.player.getZ();
		if (hasLast) {
			double inst = Math.hypot(x - lastX, z - lastZ) * 20.0;
			speed = speed * 0.6 + inst * 0.4;
		}
		lastX = x; lastZ = z; hasLast = true;
	}

	private static String ping(Minecraft mc) {
		if (mc.getConnection() == null) return "-";
		PlayerInfo info = mc.getConnection().getPlayerInfo(mc.player.getUUID());
		return info == null ? "-" : info.getLatency() + " ms";
	}

	private static String facingAxis(Minecraft mc) {
		return switch (mc.player.getDirection()) {
			case NORTH -> "-Z"; case SOUTH -> "+Z"; case EAST -> "+X"; case WEST -> "-X"; default -> "";
		};
	}

	private static String pretty(String path) {
		StringBuilder b = new StringBuilder();
		for (String p : path.split("_")) b.append(b.isEmpty() ? "" : " ").append(cap(p));
		return b.toString();
	}

	private static String cap(String s) {
		return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1);
	}
}
