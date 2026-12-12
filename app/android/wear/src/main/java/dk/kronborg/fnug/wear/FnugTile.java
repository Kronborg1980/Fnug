package dk.kronborg.fnug.wear;

import androidx.wear.protolayout.ActionBuilders;
import androidx.wear.protolayout.ColorBuilders;
import androidx.wear.protolayout.DimensionBuilders;
import androidx.wear.protolayout.LayoutElementBuilders;
import androidx.wear.protolayout.ModifiersBuilders;
import androidx.wear.protolayout.ResourceBuilders;
import androidx.wear.protolayout.TimelineBuilders;
import androidx.wear.tiles.RequestBuilders;
import androidx.wear.tiles.TileBuilders;
import androidx.wear.tiles.TileService;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.List;

/** Fælles kode for Fnugs sider (tiles): swipe fra urskiven for at se dem. */
public abstract class FnugTile extends TileService {
    static final String RES = "3";

    /** Overskrift og linjer: {tekst, farve-tone} */
    abstract String title();
    abstract List<String[]> lines();

    static LayoutElementBuilders.Text text(String s, float sp, int color, boolean bold) {
        return new LayoutElementBuilders.Text.Builder()
            .setText(s == null ? "" : s)
            .setMaxLines(2)
            .setFontStyle(new LayoutElementBuilders.FontStyle.Builder()
                .setSize(DimensionBuilders.sp(sp))
                .setColor(ColorBuilders.argb(color))
                .setWeight(bold ? LayoutElementBuilders.FONT_WEIGHT_MEDIUM : LayoutElementBuilders.FONT_WEIGHT_NORMAL)
                .build())
            .build();
    }

    @Override
    protected ListenableFuture<TileBuilders.Tile> onTileRequest(RequestBuilders.TileRequest req) {
        LayoutElementBuilders.Column.Builder col = new LayoutElementBuilders.Column.Builder()
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER);
        col.addContent(new LayoutElementBuilders.Image.Builder()
            .setResourceId("fnug")
            .setWidth(DimensionBuilders.dp(52)).setHeight(DimensionBuilders.dp(52)).build());
        col.addContent(text(title(), 14, 0xFFFFC09A, true));
        col.addContent(new LayoutElementBuilders.Spacer.Builder().setHeight(DimensionBuilders.dp(4)).build());
        for (String[] l : lines()) col.addContent(text(l[0], 13, MainActivity.tone(l.length > 1 ? l[1] : ""), false));
        if (Data.stale(this)) col.addContent(text("Åbn Fnug på telefonen for nye tal", 10, 0x80FFFFFF, false));

        ModifiersBuilders.Clickable open = new ModifiersBuilders.Clickable.Builder()
            .setId("open")
            .setOnClick(new ActionBuilders.LaunchAction.Builder()
                .setAndroidActivity(new ActionBuilders.AndroidActivity.Builder()
                    .setPackageName(getPackageName())
                    .setClassName(MainActivity.class.getName())
                    .build())
                .build())
            .build();
        LayoutElementBuilders.Box root = new LayoutElementBuilders.Box.Builder()
            .setWidth(DimensionBuilders.expand()).setHeight(DimensionBuilders.expand())
            .setModifiers(new ModifiersBuilders.Modifiers.Builder().setClickable(open).build())
            .addContent(col.build())
            .build();
        TileBuilders.Tile tile = new TileBuilders.Tile.Builder()
            .setResourcesVersion(RES)
            .setFreshnessIntervalMillis(15 * 60 * 1000L)
            .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(root))
            .build();
        return Futures.immediateFuture(tile);
    }

    @Override
    protected ListenableFuture<ResourceBuilders.Resources> onTileResourcesRequest(RequestBuilders.ResourcesRequest req) {
        return Futures.immediateFuture(new ResourceBuilders.Resources.Builder()
            .setVersion(RES)
            .addIdToImageMapping("fnug", new ResourceBuilders.ImageResource.Builder()
                .setAndroidResourceByResId(new ResourceBuilders.AndroidImageResourceByResId.Builder()
                    .setResourceId(R.drawable.fnug_still).build())
                .build())
            .build());
    }
}
