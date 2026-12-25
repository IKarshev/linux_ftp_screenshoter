<?php

namespace App\Providers;

use Native\Desktop\Contracts\ProvidesPhpIni;
use Native\Desktop\Facades\Menu;
use Native\Desktop\Facades\MenuBar;
use Native\Desktop\Facades\Window;

class NativeAppServiceProvider implements ProvidesPhpIni
{
    /**
     * Executed once the native application has been booted.
     * Use this method to open windows, register global shortcuts, etc.
     */
    public function boot(): void
    {
        Window::open()->title('Контур · Захват экрана')->width(980)->height(760)->minWidth(660)->minHeight(540)->hideMenu()->showDevTools(false)->rememberState();
        MenuBar::create()->onlyShowContextMenu()->showDockIcon()->tooltip('Контур · Захват экрана')
            ->withContextMenu(Menu::make(
                Menu::label('Открыть Контур')->id('open-main'),
                Menu::label('Остановить запись')->id('stop-recording'),
                Menu::separator(),
                Menu::quit('Выйти')
            ));
    }

    /**
     * Return an array of php.ini directives to be set.
     */
    public function phpIni(): array
    {
        return [
            'post_max_size' => '28M',
            'upload_max_filesize' => '25M',
            'max_execution_time' => '1900',
        ];
    }
}
