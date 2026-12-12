package io.github.dingzhibo.ciphervault;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // 必须在 super.onCreate 之前注册自定义原生插件
        registerPlugin(NativeBiometricPlugin.class);
        registerPlugin(NativeReminderPlugin.class);
        super.onCreate(savedInstanceState);
        // 强制深色沉浸状态栏与导航栏（保证顶部时间/电量图标为清晰白色）
        EdgeToEdge.enable(
            this,
            SystemBarStyle.dark(Color.TRANSPARENT),
            SystemBarStyle.dark(Color.TRANSPARENT)
        );
    }
}
