package pt.allshop.app;

import android.content.IntentSender;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.InstallState;
import com.google.android.play.core.install.InstallStateUpdatedListener;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallStatus;
import com.google.android.play.core.install.model.UpdateAvailability;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin implements InstallStateUpdatedListener {
    private static final int UPDATE_REQUEST_CODE = 7412;
    private AppUpdateManager manager;

    @Override
    public void load() {
        manager = AppUpdateManagerFactory.create(getContext());
        manager.registerListener(this);
    }

    @PluginMethod
    public void checkUpdate(PluginCall call) {
        manager.getAppUpdateInfo()
            .addOnSuccessListener(info -> call.resolve(updateInfo(info)))
            .addOnFailureListener(error -> call.reject("Não foi possível verificar atualizações.", error));
    }

    @PluginMethod
    public void startUpdate(PluginCall call) {
        final String requestedMode = call.getString("mode", "FLEXIBLE");
        final int updateType = "IMMEDIATE".equals(requestedMode)
            ? AppUpdateType.IMMEDIATE
            : AppUpdateType.FLEXIBLE;

        manager.getAppUpdateInfo()
            .addOnSuccessListener(info -> {
                if (info.updateAvailability() != UpdateAvailability.UPDATE_AVAILABLE || !info.isUpdateTypeAllowed(updateType)) {
                    call.reject("A atualização pedida não está disponível para esta instalação.");
                    return;
                }

                try {
                    boolean started = manager.startUpdateFlowForResult(
                        info,
                        getActivity(),
                        AppUpdateOptions.newBuilder(updateType).build(),
                        UPDATE_REQUEST_CODE
                    );
                    JSObject result = new JSObject();
                    result.put("started", started);
                    call.resolve(result);
                } catch (IntentSender.SendIntentException error) {
                    call.reject("Não foi possível abrir o instalador da Google Play.", error);
                }
            })
            .addOnFailureListener(error -> call.reject("Não foi possível iniciar a atualização.", error));
    }

    @PluginMethod
    public void completeUpdate(PluginCall call) {
        manager.completeUpdate()
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(error -> call.reject("Não foi possível concluir a atualização.", error));
    }

    @Override
    public void onStateUpdate(InstallState state) {
        JSObject result = new JSObject();
        result.put("status", state.installStatus());
        result.put("bytesDownloaded", state.bytesDownloaded());
        result.put("totalBytes", state.totalBytesToDownload());
        result.put("downloaded", state.installStatus() == InstallStatus.DOWNLOADED);
        notifyListeners("downloadState", result, true);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        manager.getAppUpdateInfo().addOnSuccessListener(info -> {
            if (info.installStatus() == InstallStatus.DOWNLOADED) {
                JSObject result = new JSObject();
                result.put("status", InstallStatus.DOWNLOADED);
                result.put("downloaded", true);
                result.put("bytesDownloaded", 0);
                result.put("totalBytes", 0);
                notifyListeners("downloadState", result, true);
            } else if (info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS) {
                try {
                    manager.startUpdateFlowForResult(
                        info,
                        getActivity(),
                        AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build(),
                        UPDATE_REQUEST_CODE
                    );
                } catch (IntentSender.SendIntentException ignored) {
                    // A Google Play volta a oferecer a atualização na próxima abertura.
                }
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (manager != null) manager.unregisterListener(this);
        super.handleOnDestroy();
    }

    private JSObject updateInfo(AppUpdateInfo info) {
        JSObject result = new JSObject();
        boolean available = info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE;
        Integer staleness = info.clientVersionStalenessDays();
        result.put("available", available);
        result.put("availableVersionCode", info.availableVersionCode());
        result.put("priority", info.updatePriority());
        if (staleness != null) result.put("stalenessDays", staleness);
        result.put("flexibleAllowed", info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE));
        result.put("immediateAllowed", info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE));
        result.put("downloaded", info.installStatus() == InstallStatus.DOWNLOADED);
        return result;
    }
}
