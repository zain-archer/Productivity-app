$ErrorActionPreference='Stop'
trap {
 $message=($_.Exception.Message -replace '%','%25' -replace "`r",'%0D' -replace "`n",'%0A')
 Write-Host "::error::$message"
 exit 1
}
$revision='4979e04f5dcaccb36057e059bbaed8a2f5288315' # whisper.cpp v1.8.2 (MIT)
$root=Join-Path (Get-Location) '.cache/whisper-source'
New-Item -ItemType Directory -Force -Path $root | Out-Null
$archive=Join-Path $root 'source.zip'
if(-not(Test-Path "$root/whisper.cpp-$revision/CMakeLists.txt")){
 Invoke-WebRequest "https://codeload.github.com/ggml-org/whisper.cpp/zip/$revision" -OutFile $archive
 & tar -xf $archive -C $root
 if($LASTEXITCODE -ne 0){throw 'Whisper source archive extraction failed'}
}
$source=Join-Path $root "whisper.cpp-$revision"
$build=Join-Path $root 'build'
function Run-CMake([string[]]$ToolArguments) {
 # Capture diagnostics without Windows PowerShell 5 treating native stderr warnings as fatal.
 $oldPreference=$ErrorActionPreference
 $ErrorActionPreference='Continue'
 $output=& cmake @ToolArguments 2>&1
 $code=$LASTEXITCODE
 $ErrorActionPreference=$oldPreference
 $output | ForEach-Object {Write-Host $_.ToString()}
 if($code -ne 0){throw ('CMake failed: '+(($output | Select-Object -Last 24 | ForEach-Object {$_.ToString()}) -join "`n"))}
}
Run-CMake -ToolArguments @('-S',$source,'-B',$build,'-A','x64','-DBUILD_SHARED_LIBS=OFF','-DGGML_NATIVE=OFF','-DGGML_OPENMP=OFF','-DWHISPER_BUILD_TESTS=OFF','-DCMAKE_POLICY_VERSION_MINIMUM=3.14','-DCMAKE_POLICY_DEFAULT_CMP0091=NEW','-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded')
Run-CMake -ToolArguments @('--build',$build,'--config','Release','--target','whisper-cli','-j','4')
New-Item -ItemType Directory -Force -Path 'native-voice' | Out-Null
Copy-Item "$build/bin/Release/whisper-cli.exe" 'native-voice/whisper-cli.exe' -Force
Get-ChildItem "$build/bin/Release" -Filter '*.dll' | Copy-Item -Destination 'native-voice' -Force
Copy-Item "$source/LICENSE" 'native-voice/WHISPER-LICENSE.txt' -Force
'whisper.cpp v1.8.2; source revision: '+$revision | Set-Content 'native-voice/WHISPER-SOURCE.txt'
