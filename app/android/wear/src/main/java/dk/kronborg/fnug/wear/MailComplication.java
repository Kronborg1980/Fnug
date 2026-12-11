package dk.kronborg.fnug.wear;

public class MailComplication extends FnugComplication {
    @Override
    String[] values(boolean preview) { return fromChip(this, "mail", "📬", "", preview, "1 ny"); }
}
