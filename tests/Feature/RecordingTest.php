<?php

use App\FtpUploader;
use App\Http\Controllers\RecordingController;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->temporaryStorage = storage_path('framework/testing/'.bin2hex(random_bytes(8)));
    $this->app->useStoragePath($this->temporaryStorage);
    File::ensureDirectoryExists(RecordingController::directory());
    $this->postJson('/profiles', ftpFixture())->assertOk();
    $this->profile = DB::table('ftp_profiles')->value('id');
});
afterEach(function () {
    File::deleteDirectory($this->temporaryStorage);
});

test('video is previewed, uploaded, and removed independently of history', function () {
    $dir = RecordingController::directory();
    file_put_contents($dir.'/draft.mp4', 'sample');
    file_put_contents($dir.'/state.json', '{"state":"ready"}');
    $this->getJson('/record')->assertJsonPath('state', 'ready');
    $this->get('/record/video')->assertOk()->assertHeader('Content-Type', 'video/mp4');
    $this->mock(FtpUploader::class)->shouldReceive('upload')->once()->with(Mockery::any(), $dir.'/draft.mp4', 'mp4')->andReturn('https://example.test/file.mp4');
    $this->postJson('/upload/'.$this->profile, ['video' => true])->assertOk();
    $this->deleteJson('/record')->assertNoContent();
    $this->get('/record/video')->assertNotFound();
    $item = $this->getJson('/history')->assertJsonCount(1)->assertJsonPath('0.format', 'mp4')->json('0');
    $this->deleteJson('/history/'.$item['id'])->assertNoContent();
    $this->getJson('/history')->assertJsonCount(0);
});
test('a missing video cannot be published', function () {
    $this->postJson('/upload/'.$this->profile, ['video' => true])->assertNotFound();
    $this->getJson('/history')->assertJsonCount(0);
});
test('screenshots are logged only after success', function () {
    $this->mock(FtpUploader::class)->shouldReceive('upload')->once()->andReturn('https://example.test/file.png');
    $this->postJson('/upload/'.$this->profile, ['image' => UploadedFile::fake()->create('shot.png', 10, 'image/png')])->assertOk();
    $this->getJson('/history')->assertJsonPath('0.format', 'png')->assertJsonPath('0.profile', 'One');
});
