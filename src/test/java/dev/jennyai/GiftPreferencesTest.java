package dev.jennyai;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GiftPreferencesTest {
    @Test
    void favoriteGiftsAreWorthMoreThanGenericOnes() {
        assertEquals(30, JennyAi.giftPointsForItem("golden_carrot", "jenny"));
        assertEquals(25, JennyAi.giftPointsForItem("cake", "jenny"));
        assertEquals(15, JennyAi.giftPointsForItem("diamond", "jenny"));

        assertEquals(30, JennyAi.giftPointsForItem("lily_of_the_valley", "mika"));
        assertEquals(25, JennyAi.giftPointsForItem("book", "mika"));
        assertEquals(25, JennyAi.giftPointsForItem("oxeye_daisy", "mika"));

        assertEquals(30, JennyAi.giftPointsForItem("allium", "lucy"));
        assertEquals(25, JennyAi.giftPointsForItem("amethyst_shard", "lucy"));
        assertEquals(20, JennyAi.giftPointsForItem("cookie", "lucy"));

        assertEquals(30, JennyAi.giftPointsForItem("oxeye_daisy", "bia"));
        assertEquals(25, JennyAi.giftPointsForItem("sunflower", "bia"));
        assertEquals(25, JennyAi.giftPointsForItem("sweet_berries", "bia"));

        assertEquals(30, JennyAi.giftPointsForItem("lily_pad", "slime"));
        assertEquals(25, JennyAi.giftPointsForItem("slime_ball", "slime"));
        assertEquals(20, JennyAi.giftPointsForItem("cookie", "slime"));

        assertEquals(30, JennyAi.giftPointsForItem("blaze_powder", "galath"));
        assertEquals(25, JennyAi.giftPointsForItem("magma_cream", "galath"));
        assertEquals(20, JennyAi.giftPointsForItem("gold_ingot", "galath"));
    }

    @Test
    void genericTiersStillWorkForEveryCharacter() {
        assertEquals(15, JennyAi.giftPointsForItem("diamond", "mika"));
        assertEquals(10, JennyAi.giftPointsForItem("bread", "lucy"));
        assertEquals(5, JennyAi.giftPointsForItem("golden_carrot", "galath"));
        assertEquals(0, JennyAi.giftPointsForItem("stone", "jenny"));
        assertEquals(0, JennyAi.giftPointsForItem("", "jenny"));
        assertEquals(0, JennyAi.giftPointsForItem(null, "jenny"));
    }

    @Test
    void favoriteDetectionIsPerCharacter() {
        assertTrue(JennyAi.isFavoriteGift("allium", "lucy"));
        assertFalse(JennyAi.isFavoriteGift("allium", "mika"));
        assertTrue(JennyAi.isFavoriteGift("golden_carrot", "jenny"));
        assertFalse(JennyAi.isFavoriteGift("golden_carrot", "lucy"));
    }
}
