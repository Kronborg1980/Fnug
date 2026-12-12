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
import org.json.JSONArray;
import org.json.JSONObject;

/** Side: "🏡 Rutiner" – tryk på en rutine for at køre den (ét tryk mere på uret for at bekræfte). */
public class RoutineTile extends TileService {
    static final String RES = "1";

    ModifiersBuilders.Clickable launch(String clickId, String routineId) {
        ActionBuilders.AndroidActivity.Builder a = new ActionBuilders.AndroidActivity.Builder()
            .setPackageName(getPackageName())
            .setClassName(routineId == null ? MainActivity.class.getName() : RunActivity.class.getName());
        if (routineId != null) a.addKeyToExtraMapping("id", new ActionBuilders.AndroidStringExtra.Builder().setValue(routineId).build());
        return new ModifiersBuilders.Clickable.Builder().setId(clickId)
            .setOnClick(new ActionBuilders.LaunchAction.Builder().setAndroidActivity(a.build()).build()).build();
    }

    LayoutElementBuilders.LayoutElement chip(String label, String clickId, String routineId) {
        return new LayoutElementBuilders.Box.Builder()
            .setWidth(DimensionBuilders.dp(150)).setHeight(DimensionBuilders.dp(30))
            .setModifiers(new ModifiersBuilders.Modifiers.Builder()
                .setClickable(launch(clickId, routineId))
                .setBackground(new ModifiersBuilders.Background.Builder()
                    .setColor(ColorBuilders.argb(0x3327C9A5))
                    .setCorner(new ModifiersBuilders.Corner.Builder().setRadius(DimensionBuilders.dp(15)).build()).build())
                .setPadding(new ModifiersBuilders.Padding.Builder().setStart(DimensionBuilders.dp(10)).setEnd(DimensionBuilders.dp(10)).build())
                .build())
            .addContent(new LayoutElementBuilders.Text.Builder().setText(label).setMaxLines(1)
                .setFontStyle(new LayoutElementBuilders.FontStyle.Builder().setSize(DimensionBuilders.sp(13))
                    .setColor(ColorBuilders.argb(0xFFFFFFFF)).setWeight(LayoutElementBuilders.FONT_WEIGHT_MEDIUM).build()).build())
            .build();
    }

    @Override
    protected ListenableFuture<TileBuilders.Tile> onTileRequest(RequestBuilders.TileRequest req) {
        LayoutElementBuilders.Column.Builder col = new LayoutElementBuilders.Column.Builder()
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER);
        col.addContent(new LayoutElementBuilders.Image.Builder().setResourceId("fnug")
            .setWidth(DimensionBuilders.dp(36)).setHeight(DimensionBuilders.dp(36)).build());
        col.addContent(FnugTile.text("🏡 Rutiner", 14, 0xFFFFC09A, true));
        JSONArray rs = null;
        try { JSONObject w = Data.get(this).optJSONObject("watch"); if (w != null) rs = w.optJSONArray("routines"); } catch (Exception ignored) { }
        int n = rs == null ? 0 : Math.min(4, rs.length());
        for (int i = 0; i < n; i++) {
            JSONObject r = rs.optJSONObject(i);
            if (r == null) continue;
            col.addContent(new LayoutElementBuilders.Spacer.Builder().setHeight(DimensionBuilders.dp(5)).build());
            col.addContent(chip(r.optString("icon", "✨") + "  " + r.optString("name"), "r" + i, r.optString("id")));
        }
        if (n == 0) col.addContent(FnugTile.text("Lav rutiner i Fnug-appen på telefonen", 12, 0xB3FFFFFF, false));
        TileBuilders.Tile tile = new TileBuilders.Tile.Builder()
            .setResourcesVersion(RES)
            .setFreshnessIntervalMillis(30 * 60 * 1000L)
            .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(new LayoutElementBuilders.Box.Builder()
                .setWidth(DimensionBuilders.expand()).setHeight(DimensionBuilders.expand()).addContent(col.build()).build()))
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
