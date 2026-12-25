<?php

namespace App\Http\Controllers;

use App\FtpUploader;
use App\Http\Requests\FtpRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Process;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class ScreenshotController extends Controller
{
    public function index(): View
    {
        return view('screenshots', ['profiles' => $this->profiles()]);
    }

    public function profiles(): Collection
    {
        return DB::table('ftp_profiles')->orderBy('name')->get(['id', 'name', 'host', 'port', 'username', 'domain', 'active']);
    }

    public function save(FtpRequest $request): JsonResponse
    {
        $data = $request->validated();
        $id = $request->integer('id');
        $old = $id ? DB::table('ftp_profiles')->find($id) : null;
        unset($data['id']);
        if ($request->filled('password')) {
            $data['password'] = Crypt::encryptString($data['password']);
        } elseif (! $old || $old->host !== $data['host'] || $old->port !== (int) $data['port'] || $old->username !== $data['username']) {
            return response()->json(['message' => 'Введите пароль для этого FTP-подключения.'], 422);
        } else {
            unset($data['password']);
        }
        $data['domain'] = rtrim($data['domain'], '/');
        DB::transaction(function () use ($id, $data) {
            DB::table('ftp_profiles')->where('active', true)->update(['active' => false]);
            $data['active'] = true;
            if ($id) {
                DB::table('ftp_profiles')->where('id', $id)->update($data);
            } else {
                DB::table('ftp_profiles')->insert($data);
            }
        });

        return response()->json(['ok' => true]);
    }

    public function activate(int $id): Response
    {
        DB::transaction(function () use ($id) {
            DB::table('ftp_profiles')->where('active', true)->update(['active' => false]);
            abort_unless(DB::table('ftp_profiles')->where('id', $id)->update(['active' => true]), 404);
        });

        return response()->noContent();
    }

    public function delete(int $id): Response
    {
        DB::transaction(function () use ($id) {
            DB::table('ftp_profiles')->where('id', $id)->delete();
            if (! DB::table('ftp_profiles')->where('active', true)->exists()) {
                DB::table('ftp_profiles')->where('id', DB::table('ftp_profiles')->min('id'))->update(['active' => true]);
            }
        });

        return response()->noContent();
    }

    public function capture(): Response
    {
        try {
            $result = Process::timeout(115)->run(['/usr/bin/python3', resource_path('capture.py')]);
            if ($result->exitCode() === 2) {
                return response()->noContent();
            }
            if ($result->successful() && str_starts_with($result->output(), "\x89PNG\r\n\x1a\n")) {
                return response($result->output(), 200, ['Content-Type' => 'image/png', 'Cache-Control' => 'no-store']);
            }
        } catch (Throwable) {
            return response()->json(['message' => 'Не удалось запустить захват или истекло время ожидания.'], 503);
        }

        return response()->json(['message' => 'Захват недоступен. Проверьте разрешение на снимки экрана, xdg-desktop-portal и python3-gi. Можно вставить скриншот через Ctrl+V.'], 503);
    }

    public function upload(Request $request, int $id, FtpUploader $ftp): JsonResponse
    {
        $profile = DB::table('ftp_profiles')->where('active', true)->find($id);
        if (! $profile) {
            return response()->json(['message' => 'Профиль изменился. Обновите окно.'], 409);
        }
        $video = $request->boolean('video');
        if ($video) {
            $path = RecordingController::directory().'/draft.mp4';
            abort_unless(is_file($path), 404);
        } else {
            $request->validate(['image' => ['required', 'file', 'mimetypes:image/png', 'max:25600']], ['image.*' => 'Нужен снимок PNG до 25 МБ.']);
            $path = $request->file('image')->getRealPath();
        }
        $format = $video ? 'mp4' : 'png';
        $bytes = filesize($path);
        try {
            $url = $ftp->upload($profile, $path, $format);
        } catch (Throwable $e) {
            return response()->json(['message' => $e instanceof \DomainException ? $e->getMessage() : 'Проверьте сохранённый пароль и настройки FTP.'], 502);
        }
        try {
            DB::table('uploads')->insert(['profile' => $profile->name, 'format' => $format, 'bytes' => $bytes, 'created' => time(), 'url' => $url]);

            return response()->json(['url' => $url]);
        } catch (Throwable) {
            return response()->json(['url' => $url, 'warning' => 'Файл загружен, но история недоступна.']);
        }
    }
}
