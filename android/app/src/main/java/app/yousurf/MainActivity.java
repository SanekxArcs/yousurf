package app.yousurf;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** YouTube Music in a WebView, with the game (assets/yousurf.js, built from src/app/entry.ts) added to its page. */
public class MainActivity extends Activity {
    private static final String HOME = "https://music.youtube.com/";

    private FrameLayout root;
    private WebView web;
    private String game;
    private boolean playing;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        game = asset("yousurf.js");
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        // The page stays clear of the system bars and the keyboard; the game takes the whole screen.
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets in = playing ? Insets.NONE : insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(in.left, in.top, in.right, in.bottom);
                // The game draws under the camera hole and keeps its buttons clear of it by itself.
                return playing ? insets : WindowInsets.CONSUMED;
            }
            v.setPadding(insets.getSystemWindowInsetLeft(), playing ? 0 : insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        PlayerService.buttons = (what, at) -> web.evaluateJavascript("window.__ysMedia && window.__ysMedia('" + what + "', " + at + ")", null);
        openPage();
    }

    private void openPage() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        // The music must survive the screen turning off.
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.addJavascriptInterface(new Host(), "YouSurfHost");
        web.setWebViewClient(new Client());
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.requestFocus();
        web.loadUrl(HOME);
    }

    private class Client extends WebViewClient {
        @Override
        public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) {
            // A new page: the game that was on the old one is gone.
            setPlaying(false);
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            if ("music.youtube.com".equals(Uri.parse(url).getHost())) v.evaluateJavascript(game, null);
        }

        /** YouTube and the Google sign-in stay here, everything else opens in the browser. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri url = r.getUrl();
            if (!r.isForMainFrame() || ours(url)) return false;
            String scheme = url.getScheme();
            if ("https".equals(scheme) || "http".equals(scheme)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (ActivityNotFoundException e) {
                    // No browser: the link does nothing.
                }
            }
            return true;
        }

        /** The system took the page's process away (out of memory): open it again instead of crashing. */
        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            setPlaying(false);
            root.removeView(v);
            v.destroy();
            openPage();
            return true;
        }
    }

    private static boolean ours(Uri url) {
        String h = url.getHost();
        if (h == null || !"https".equals(url.getScheme())) return false;
        // Signing in passes through the Google domain of the country too, such as accounts.google.pl.
        return h.equals("youtube.com") || h.endsWith(".youtube.com") || h.equals("google.com") || h.endsWith(".google.com") || h.startsWith("accounts.google.");
    }

    /** What the game may ask of the app. Every frame of the page can see it, so it only knows harmless things. */
    private class Host {
        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public void game(boolean open) {
            runOnUiThread(() -> setPlaying(open));
        }

        @JavascriptInterface
        public void media(String json) {
            runOnUiThread(() -> {
                if (!isDestroyed()) PlayerService.show(MainActivity.this, json);
            });
        }
    }

    private void setPlaying(boolean on) {
        if (playing == on) return;
        playing = on;
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideBars();
        root.requestApplyInsets();
    }

    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c == null) return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (playing) c.hide(WindowInsets.Type.systemBars());
            else c.show(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(playing
                ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                : 0);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus && playing) hideBars();
    }

    /** In the game a gamepad belongs to the page: a button it leaves alone must not become the system's Back or OK. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (playing && !web.hasFocus()) web.requestFocus();
        return super.dispatchKeyEvent(e) || (playing && KeyEvent.isGamepadButton(e.getKeyCode()));
    }

    /** The same for the sticks, which would turn into arrow keys. */
    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if (playing && !web.hasFocus()) web.requestFocus();
        return super.dispatchGenericMotionEvent(e) || (playing && e.isFromSource(InputDevice.SOURCE_JOYSTICK));
    }

    /** Back: the game first, then the page's history, then out to the home screen with the music still there. */
    private void back() {
        web.evaluateJavascript("!!(window.__ysBack && window.__ysBack())", used -> {
            if ("true".equals(used)) return;
            if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        back();
    }

    @Override
    protected void onStart() {
        super.onStart();
        web.evaluateJavascript("window.__ysShow && window.__ysShow()", null);
    }

    @Override
    protected void onStop() {
        super.onStop();
        web.evaluateJavascript("window.__ysHide && window.__ysHide()", null);
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        PlayerService.buttons = null;
        stopService(new Intent(this, PlayerService.class));
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }

    private String asset(String name) {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException("The app was built without " + name, e);
        }
    }
}
