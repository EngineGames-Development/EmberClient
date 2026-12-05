package dev.ember.client.hud;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;

public class ArmorModule extends HudModule {
	private static final EquipmentSlot[] SLOTS = {
			EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET, EquipmentSlot.MAINHAND
	};

	public ArmorModule() {
		super("armor", "Armor Status", true, 4, 200);
	}

	@Override public int width(Minecraft mc) { return 18 + mc.font.width("0000") + PAD * 2; }

	@Override public int height(Minecraft mc) { return SLOTS.length * 17 + PAD * 2; }

	@Override
	public void draw(GuiGraphicsExtractor g, Minecraft mc, int x, int y) {
		box(g, x, y, width(mc), height(mc));
		for (int i = 0; i < SLOTS.length; i++) {
			ItemStack s = mc.player.getItemBySlot(SLOTS[i]);
			int iy = y + PAD + i * 17;
			if (s.isEmpty()) continue;
			g.item(s, x + PAD, iy);
			String t;
			int color = 0xFFFFFFFF;
			if (s.isDamageableItem()) {
				int left = s.getMaxDamage() - s.getDamageValue();
				t = String.valueOf(left);
				float f = left / (float) s.getMaxDamage();
				color = f > 0.5f ? 0xFF55FF55 : f > 0.2f ? 0xFFFFFF55 : 0xFFFF5555;
			} else {
				t = s.getCount() > 1 ? String.valueOf(s.getCount()) : "";
			}
			text(g, mc, t, x + PAD + 18, iy + 4, color);
		}
	}
}
