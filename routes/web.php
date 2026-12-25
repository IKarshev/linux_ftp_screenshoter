<?php

use App\Http\Controllers\RecordingController;
use App\Http\Controllers\ScreenshotController;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Native\Desktop\Facades\Window;

Route::controller(ScreenshotController::class)->group(function () {
    Route::get('/', 'index');
    Route::get('/profiles', 'profiles');
    Route::post('/profiles', 'save');
    Route::post('/profiles/{id}/activate', 'activate')->whereNumber('id');
    Route::delete('/profiles/{id}', 'delete')->whereNumber('id');
    Route::post('/capture', 'capture');
    Route::post('/upload/{id}', 'upload')->whereNumber('id');
});

Route::get('/history', fn () => DB::table('uploads')->orderByDesc('id')->get());
Route::delete('/history/{id}', function (int $id) {
    DB::table('uploads')->where('id', $id)->delete();

    return response()->noContent();
})->whereNumber('id');
Route::post('/tray', function () {
    abort_unless(config('nativephp-internal.running'), 404);
    Window::hide('main');

    return response()->noContent();
});
Route::controller(RecordingController::class)->group(function () {
    Route::post('/record', 'start');
    Route::get('/record', 'state');
    Route::post('/record/stop', 'stop');
    Route::get('/record/video', 'video');
    Route::delete('/record', 'discard');
});
