package dev.ember.client.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;

/** Persistent settings, stored as JSON in .minecraft/config/ember-client.json. */
public final class EmberConfig {
	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
	private static final Path FILE = FabricLoader.getInstance().getConfigDir().resolve("ember-client.json");

	private static EmberConfig instance = new EmberConfig();

	/** Per-module state, keyed by module id. */
	public Map<String, ModuleState> modules = new LinkedHashMap<>();
	public int accentColor = 0xFFFF7A2E;
	public boolean textShadow = true;
	public boolean background = true;
	public float zoomFactor = 4.0f;
	public boolean smoothZoom = true;
	public boolean fullbright = false;
	public float hudScale = 1.0f;
	public boolean uiSounds = true;
	public boolean roundedHud = true;

	public static final class ModuleState {
		public boolean enabled = true;
		public int x;
		public int y;

		public ModuleState() {}

		public ModuleState(boolean enabled, int x, int y) {
			this.enabled = enabled;
			this.x = x;
			this.y = y;
		}
	}

	public static EmberConfig get() {
		return instance;
	}

	public ModuleState state(String id, boolean defEnabled, int defX, int defY) {
		return modules.computeIfAbsent(id, k -> new ModuleState(defEnabled, defX, defY));
	}

	public static void load() {
		if (Files.exists(FILE)) {
			try (Reader r = Files.newBufferedReader(FILE)) {
				EmberConfig loaded = GSON.fromJson(r, EmberConfig.class);
				if (loaded != null) {
					if (loaded.modules == null) loaded.modules = new LinkedHashMap<>();
					instance = loaded;
				}
			} catch (Exception e) {
				System.err.println("[Ember] Could not read config, using defaults: " + e);
			}
		}
	}

	public static void save() {
		try {
			Files.createDirectories(FILE.getParent());
			try (Writer w = Files.newBufferedWriter(FILE)) {
				GSON.toJson(instance, w);
			}
		} catch (IOException e) {
			System.err.println("[Ember] Could not save config: " + e);
		}
	}
}
