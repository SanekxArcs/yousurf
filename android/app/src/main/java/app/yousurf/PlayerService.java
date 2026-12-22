package app.yousurf;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The song in the system's player: the notification, the lock screen, and the buttons of headphones and watches.
 * The page says what is playing (see `media` in src/ui/host.ts), and the buttons go back to the page.
 */
public class PlayerService extends Service {
    /** Takes "play", "pause", "next", "prev" or "seek" with a time in seconds. */
    interface Buttons {
        void press(String what, double at);
    }

    static Buttons buttons;
    private static JSONObject song;
    private static PlayerService live;

    private static final String CHANNEL = "player";
    private final Handler main = new Handler(Looper.getMainLooper());
    private MediaSession session;
    private String artUrl = "";
    private Bitmap art;

    /** On the main thread. The service starts with the first song that plays, while the app is on the screen. */
    static void show(Context c, String json) {
        try {
            song = new JSONObject(json);
        } catch (JSONException e) {
            return;
        }
        if (live != null) live.update();
        else if (song.optBoolean("playing")) {
            try {
                c.startForegroundService(new Intent(c, PlayerService.class));
            } catch (IllegalStateException e) {
                // The app is already in the background: the next update from the foreground starts it.
            }
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        live = this;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Player", NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(ch);
        session = new MediaSession(this, "YouSurf");
        session.setSessionActivity(openApp());
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                press("play", 0);
            }

            @Override
            public void onPause() {
                press("pause", 0);
            }

            @Override
            public void onStop() {
                press("pause", 0);
            }

            @Override
            public void onSkipToNext() {
                press("next", 0);
            }

            @Override
            public void onSkipToPrevious() {
                press("prev", 0);
            }

            @Override
            public void onSeekTo(long ms) {
                press("seek", ms / 1000.0);
            }
        }, main);
        session.setActive(true);
        update();
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        String what = i == null ? null : i.getAction();
        if (what != null) press(what, 0);
        return START_NOT_STICKY;
    }

    private static void press(String what, double at) {
        if (buttons != null) buttons.press(what, at);
    }

    private void update() {
        if (song == null) song = new JSONObject();
        boolean playing = song.optBoolean("playing");
        loadArt(song.optString("art"));
        MediaMetadata.Builder m = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, song.optString("title"))
            .putString(MediaMetadata.METADATA_KEY_ARTIST, song.optString("artist"))
            .putLong(MediaMetadata.METADATA_KEY_DURATION, (long) (song.optDouble("duration", 0) * 1000));
        if (art != null) m.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art);
        session.setMetadata(m.build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP
                | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, (long) (song.optDouble("position", 0) * 1000), playing ? 1 : 0)
            .build());

        Notification n = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_note)
            .setContentTitle(song.optString("title"))
            .setContentText(song.optString("artist"))
            .setLargeIcon(art)
            .setContentIntent(openApp())
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(playing)
            .addAction(button("prev", "Previous", android.R.drawable.ic_media_previous))
            .addAction(playing ? button("pause", "Pause", android.R.drawable.ic_media_pause) : button("play", "Play", android.R.drawable.ic_media_play))
            .addAction(button("next", "Next", android.R.drawable.ic_media_next))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
            .build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(1, n);
    }

    private Notification.Action button(String what, String label, int icon) {
        PendingIntent p = PendingIntent.getService(this, 0, new Intent(this, PlayerService.class).setAction(what), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), label, p).build();
    }

    private PendingIntent openApp() {
        return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    }

    /** Covers come from Google's image servers only: the address was given by the page. */
    private void loadArt(String url) {
        if (url.equals(artUrl)) return;
        artUrl = url;
        art = null;
        Uri u = Uri.parse(url);
        String h = u.getHost();
        if (h == null || !"https".equals(u.getScheme()) || !(h.endsWith(".ytimg.com") || h.endsWith(".googleusercontent.com") || h.endsWith(".ggpht.com"))) return;
        new Thread(() -> {
            Bitmap b = null;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(8000);
                try (InputStream in = c.getInputStream()) {
                    b = BitmapFactory.decodeStream(in);
                } finally {
                    c.disconnect();
                }
            } catch (IOException e) {
                // No cover then.
            }
            Bitmap done = b;
            main.post(() -> {
                if (live != this || done == null || !url.equals(artUrl)) return;
                art = done;
                update();
            });
        }).start();
    }

    /** Swiped away from the recent apps: the page is gone, and so is the music. */
    @Override
    public void onTaskRemoved(Intent i) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        live = null;
        session.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }
}
