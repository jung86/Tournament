package io.github.jung86.tournament;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * Wraps https://jung86.github.io/Tournament/ in a full-screen WebView.
 * The site itself is the app, so every site deploy shows up without reinstalling.
 */
public class MainActivity extends Activity {

    private static final String HOME_URL = "https://jung86.github.io/Tournament/";
    private static final String SITE_HOST = "jung86.github.io";
    private static final String SITE_PATH = "/Tournament";
    private static final int REQ_FILE = 1001;
    private static final int REQ_STORAGE = 1002;

    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    private PendingSave pendingSave;

    private static final class PendingSave {
        final String dataUrl;
        final String fileName;
        PendingSave(String dataUrl, String fileName) { this.dataUrl = dataUrl; this.fileName = fileName; }
    }

    // Lets the page save blob downloads (CSV / Excel exports) and print, which a plain WebView cannot do.
    private static final String BRIDGE_JS = "(function(){"
        + "if(window.__mtmAppBridge)return;window.__mtmAppBridge=true;"
        + "var blobs={};var oc=URL.createObjectURL.bind(URL);"
        + "URL.createObjectURL=function(o){var u=oc(o);try{if(o instanceof Blob)blobs[u]=o;}catch(e){}return u;};"
        + "function save(a){var href=a.href||'';var b=blobs[href];"
        + "var name=a.getAttribute('download')||'download';"
        + "if(b){var r=new FileReader();r.onload=function(){MTMApp.saveFile(String(r.result),name);};r.readAsDataURL(b);return true;}"
        + "if(href.indexOf('data:')===0){MTMApp.saveFile(href,name);return true;}return false;}"
        + "var oclick=HTMLAnchorElement.prototype.click;"
        + "HTMLAnchorElement.prototype.click=function(){if(this.hasAttribute('download')&&save(this))return;return oclick.apply(this,arguments);};"
        + "document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[download]');if(a&&save(a))e.preventDefault();},true);"
        + "window.print=function(){MTMApp.print(document.title||'print');};"
        + "})();";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        webView = new WebView(this);
        webView.setBackgroundColor(0xFF0E1012);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setUserAgentString(s.getUserAgentString() + " MTMApp/1");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new Bridge(), "MTMApp");
        webView.setWebViewClient(new SiteClient());
        webView.setWebChromeClient(new ChromeClient());
        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            if (url != null && url.startsWith("http")) openExternal(Uri.parse(url));
        });

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(startUrl(getIntent()));
        }
    }

    private String startUrl(Intent intent) {
        if (intent != null && intent.getData() != null && isSiteUrl(intent.getData())) {
            return intent.getData().toString();
        }
        return HOME_URL;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent != null && intent.getData() != null && isSiteUrl(intent.getData())) {
            webView.loadUrl(intent.getData().toString());
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    protected void onResume() {
        super.onResume();
        webView.onResume();
    }

    @Override
    protected void onPause() {
        webView.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    private static boolean isSiteUrl(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        String path = uri.getPath() == null ? "" : uri.getPath();
        return "https".equalsIgnoreCase(scheme)
            && SITE_HOST.equalsIgnoreCase(uri.getHost())
            && path.startsWith(SITE_PATH);
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "열 수 있는 앱이 없어요", Toast.LENGTH_SHORT).show();
        }
    }

    private boolean isOnline() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkInfo info = cm.getActiveNetworkInfo();
        return info != null && info.isConnected();
    }

    private final class SiteClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String scheme = uri.getScheme() == null ? "" : uri.getScheme();
            if (isSiteUrl(uri)) return false;
            if (scheme.equals("http") || scheme.equals("https")) {
                // Firebase sign-in helpers stay inside the app; every other site opens in the phone's browser.
                String host = uri.getHost() == null ? "" : uri.getHost();
                if (host.endsWith("firebaseapp.com") || host.endsWith("googleapis.com")) return false;
            }
            openExternal(uri);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            view.evaluateJavascript(BRIDGE_JS, null);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            view.evaluateJavascript(BRIDGE_JS, null);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            String html = "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>body{background:#0e1012;color:#eee;font-family:sans-serif;display:flex;flex-direction:column;"
                + "align-items:center;justify-content:center;height:90vh;text-align:center;padding:20px}"
                + "button{margin-top:18px;padding:14px 28px;font-size:17px;font-weight:700;border:0;border-radius:10px;"
                + "background:#ff4f9a;color:#111}</style></head><body>"
                + "<h2>" + (isOnline() ? "사이트에 연결하지 못했어요" : "인터넷 연결이 없어요") + "</h2>"
                + "<p>와이파이나 데이터를 확인한 뒤 다시 시도해 주세요.</p>"
                + "<button onclick=\"location.replace('" + HOME_URL + "')\">다시 시도</button></body></html>";
            view.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
        }
    }

    private final class ChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            Intent intent;
            try {
                intent = params.createIntent();
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                startActivityForResult(intent, REQ_FILE);
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                Toast.makeText(MainActivity.this, "파일을 고를 수 있는 앱이 없어요", Toast.LENGTH_SHORT).show();
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (fileCallback != null) {
                fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                fileCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_STORAGE && pendingSave != null) {
            PendingSave p = pendingSave;
            pendingSave = null;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                writeDownload(p.dataUrl, p.fileName);
            } else {
                Toast.makeText(this, "저장 권한이 없어 파일을 저장하지 못했어요", Toast.LENGTH_LONG).show();
            }
        }
    }

    private void writeDownload(String dataUrl, String rawName) {
        String fileName = rawName.replaceAll("[\\\\/:*?\"<>|]", "_");
        int comma = dataUrl.indexOf(',');
        if (comma < 0) return;
        String header = dataUrl.substring(5, comma);
        String mime = header.contains(";") ? header.substring(0, header.indexOf(';')) : header;
        if (mime.isEmpty()) mime = "application/octet-stream";
        byte[] bytes = header.contains("base64")
            ? Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
            : Uri.decode(dataUrl.substring(comma + 1)).getBytes();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                values.put(MediaStore.Downloads.MIME_TYPE, mime);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("no uri");
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    out.write(bytes);
                }
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                try (OutputStream out = new FileOutputStream(new File(dir, fileName))) {
                    out.write(bytes);
                }
            }
            Toast.makeText(this, "다운로드 폴더에 저장했어요: " + fileName, Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            Toast.makeText(this, "파일을 저장하지 못했어요", Toast.LENGTH_LONG).show();
        }
    }

    private final class Bridge {
        private final Handler main = new Handler(Looper.getMainLooper());

        @JavascriptInterface
        public void saveFile(String dataUrl, String fileName) {
            main.post(() -> {
                if (Build.VERSION.SDK_INT < 29
                    && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    pendingSave = new PendingSave(dataUrl, fileName);
                    requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
                    return;
                }
                writeDownload(dataUrl, fileName);
            });
        }

        @JavascriptInterface
        public void print(String title) {
            main.post(() -> {
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (pm == null) return;
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(title);
                pm.print(title, adapter, new PrintAttributes.Builder().build());
            });
        }
    }
}
