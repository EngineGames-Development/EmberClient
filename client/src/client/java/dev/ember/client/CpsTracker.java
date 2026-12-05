package dev.ember.client;

import java.util.ArrayDeque;

/** Counts mouse clicks over the last second. */
public final class CpsTracker {
	private static final ArrayDeque<Long> LEFT = new ArrayDeque<>();
	private static final ArrayDeque<Long> RIGHT = new ArrayDeque<>();

	private CpsTracker() {}

	public static synchronized void click(int button) {
		long now = System.currentTimeMillis();
		if (button == 0) LEFT.add(now);
		else if (button == 1) RIGHT.add(now);
	}

	public static synchronized int left() {
		return count(LEFT);
	}

	public static synchronized int right() {
		return count(RIGHT);
	}

	private static int count(ArrayDeque<Long> q) {
		long cutoff = System.currentTimeMillis() - 1000;
		while (!q.isEmpty() && q.peekFirst() < cutoff) q.pollFirst();
		return q.size();
	}
}
