package app.ufuq.engine;

import android.graphics.Color;
import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

/** Keeps Capacitor's bridge and the existing UFUQ web engine unchanged. */
public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (bridge != null) {
            WebView webView = bridge.getWebView();
            webView.setBackgroundColor(Color.rgb(7, 9, 13));
            webView.getSettings().setDomStorageEnabled(true);
            webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
        }
    }

    @Override
    protected void load() {
        // Register the app-owned updater before Capacitor creates its bridge.
        registerPlugin(UfuqUpdatePlugin.class);
        super.load();
    }

    @Override
    public void onBackPressed() {
        // Hash routes are real WebView history entries, so Back returns to the
        // previous studio/hub screen before leaving the application.
        if (bridge != null && bridge.getWebView().canGoBack()) {
            bridge.getWebView().goBack();
            return;
        }
        super.onBackPressed();
    }
}
