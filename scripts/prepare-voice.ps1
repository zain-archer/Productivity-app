$ErrorActionPreference='Stop'
$revision='4979e04f5dcaccb36057e059bbaed8a2f5288315' # whisper.cpp v1.8.2 (MIT)
$root=Join-Path (Get-Location) '.cache/whisper-source'
New-Item -ItemType Directory -Force -Path $root | Out-Null
$archive=Join-Path $root 'source.zip'
if(-not(Test-Path "$root/whisper.cpp-$revision/CMakeLists.txt")){
 Invoke-WebRequest "https://codeload.github.com/ggml-org/whisper.cpp/zip/$revision" -OutFile $archive
 Expand-Archive -Path $archive -DestinationPath $root -Force
}
$source=Join-Path $root "whisper.cpp-$revision"
$build=Join-Path $root 'build'
cmake -S $source -B $build -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF -DWHISPER_BUILD_TESTS=OFF -DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded
if($LASTEXITCODE -ne 0){throw 'Whisper configure failed'}
cmake --build $build --config Release --target whisper-cli -j 4
if($LASTEXITCODE -ne 0){throw 'Whisper build failed'}
New-Item -ItemType Directory -Force -Path 'native-voice' | Out-Null
Copy-Item "$build/bin/Release/whisper-cli.exe" 'native-voice/whisper-cli.exe' -Force
Get-ChildItem "$build/bin/Release" -Filter '*.dll' | Copy-Item -Destination 'native-voice' -Force
Copy-Item "$source/LICENSE" 'native-voice/WHISPER-LICENSE.txt' -Force
'whisper.cpp v1.8.2; source revision: '+$revision | Set-Content 'native-voice/WHISPER-SOURCE.txt'
