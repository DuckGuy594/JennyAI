package dev.jennyai;

import java.util.List;

/** Ações do menu radial. A ordem é compartilhada entre servidor e cliente. */
public final class JennyMenuActions {
    public static final String TALK = "talk";
    public static final String FOLLOW = "follow";
    public static final String STAY = "stay";
    public static final String COME = "come";
    public static final String SIT = "sit";
    public static final String STAND = "stand";
    public static final String LIE = "lie";
    public static final String HUG = "hug";
    public static final String INTIMACY = "intimacy";
    public static final String GIFT = "gift";
    public static final String STATUS = "status";
    public static final String CHOOSE = "choose";

    /** Ações exibidas ao redor do menu. "choose" fica no centro. */
    public static final List<String> ORDER = List.of(
            TALK, FOLLOW, STAY, COME, SIT, LIE, HUG, INTIMACY, GIFT, STATUS);

    private JennyMenuActions() {}
}
