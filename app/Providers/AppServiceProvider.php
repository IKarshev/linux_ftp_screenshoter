<?php

namespace App\Providers;

use App\Http\Controllers\RecordingController;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\ServiceProvider;
use Native\Desktop\Events\Menu\MenuItemClicked;
use Native\Desktop\Events\MenuBar\MenuBarClicked;
use Native\Desktop\Facades\Window;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Event::listen(MenuBarClicked::class, fn () => Window::show('main'));
        Event::listen(MenuItemClicked::class, function (MenuItemClicked $event) {
            $id = $event->item['id'] ?? null;
            if ($id === 'stop-recording') {
                app(RecordingController::class)->stop();
            }
            if (in_array($id, ['open-main', 'stop-recording'], true)) {
                Window::show('main');
            }
        });
    }
}
