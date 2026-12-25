<?php

namespace App\Http\Controllers;

use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Symfony\Component\HttpFoundation\Response;

class RecordingController extends Controller
{
    public static function directory(): string
    {
        return storage_path('app/private/recording');
    }

    public function start(): Response
    {
        File::ensureDirectoryExists(self::directory(), 0700);
        $result = Process::timeout(8)->run(['/usr/bin/python3', resource_path('record.py'), self::directory()]);
        if (! $result->successful()) {
            return response()->json(['message' => 'Не удалось начать запись. Проверьте GStreamer или завершите текущую запись.'], 409);
        }

        return $this->state();
    }

    public function state(): Response
    {
        $file = self::directory().'/state.json';
        $state = is_file($file) ? json_decode(file_get_contents($file), true) : ['state' => 'idle'];
        if (in_array($state['state'], ['recording', 'choosing', 'finishing'], true)) {
            $lock = fopen(self::directory().'/lock', 'a');
            if (flock($lock, LOCK_EX | LOCK_NB)) {
                $state = ['state' => 'error'];
            }
            fclose($lock);
        }

        return response()->json($state)->header('Cache-Control', 'no-store');
    }

    public function stop(): Response
    {
        if (is_dir(self::directory())) {
            touch(self::directory().'/stop');
        }

        return response()->noContent();
    }

    public function video(): Response
    {
        $file = self::directory().'/draft.mp4';
        abort_unless(is_file($file), 404);

        return response()->file($file, ['Content-Type' => 'video/mp4', 'Cache-Control' => 'private, no-store']);
    }

    public function discard(): Response
    {
        if (is_file(self::directory().'/draft.mp4')) {
            File::delete(self::directory().'/state.json', self::directory().'/draft.mp4');
        }

        return response()->noContent();
    }
}
