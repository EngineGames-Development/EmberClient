package dev.ember.client;

import com.mojang.blaze3d.platform.InputConstants;
import dev.ember.client.config.EmberConfig;
import dev.ember.client.hud.HudOverlay;
import dev.ember.client.hud.Modules;
import dev.ember.client.screen.EmberMenuScreen;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;

public class EmberClient implements ClientModInitializer {
	public static final String MOD_ID = "ember";

	public static KeyMapping menuKey;
	public static KeyMapping zoomKey;
	public static KeyMapping fullbrightKey;

	public static Identifier id(String path) {
		return Identifier.fromNamespaceAndPath(MOD_ID, path);
	}

	@Override
	public void onInitializeClient() {
		EmberConfig.load();
		Modules.init();

		KeyMapping.Category category = KeyMapping.Category.register(id("main"));
		menuKey = KeyMappingHelper.registerKeyMapping(new KeyMapping(
				"key.ember.menu", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_RIGHT_SHIFT, category));
		zoomKey = KeyMappingHelper.registerKeyMapping(new KeyMapping(
				"key.ember.zoom", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_C, category));

		fullbrightKey = KeyMappingHelper.registerKeyMapping(new KeyMapping(
				"key.ember.fullbright", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_G, category));

		HudElementRegistry.attachElementBefore(VanillaHudElements.CHAT, id("hud"), new HudOverlay());

		ClientTickEvents.END_CLIENT_TICK.register(this::onTick);
	}

	private boolean appliedOnce;

	private void onTick(Minecraft mc) {
		while (menuKey.consumeClick()) {
			mc.setScreenAndShow(new EmberMenuScreen(null));
		}
		while (fullbrightKey.consumeClick()) Fullbright.toggle();
		if (!appliedOnce) { Fullbright.apply(); appliedOnce = true; }
		Modules.tick(mc);
	}
}
